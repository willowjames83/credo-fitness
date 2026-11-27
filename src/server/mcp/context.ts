import { and, eq, gt } from "drizzle-orm";
import type { CollectionName, Collections, DistanceUnit, MassUnit, UserData } from "@/domain/types";
import { requireDb } from "../db";
import { mcpWrites } from "../db/schema";
import { ChangeSetError, RecordValidationError, readUserData, writeRecords, type ChangeSet } from "../records";
import type { McpPrincipal } from "./auth";
import { ToolFailure } from "./tools/define";

/**
 * Per-request state shared by the tools: the authenticated principal, one clock reading, the
 * user's data (read once per request, refreshed after a write) and the write path.
 */

/** How long a record created through MCP can be deleted with `delete_record`. */
export const DELETE_WINDOW_MS = 24 * 60 * 60_000;

export interface Units {
  mass: MassUnit;
  distance: DistanceUnit;
}

export class ToolContext {
  private cache: Promise<UserData> | null = null;

  constructor(
    readonly principal: McpPrincipal,
    readonly now: number = Date.now(),
  ) {}

  get userId(): string {
    return this.principal.userId;
  }

  data(): Promise<UserData> {
    this.cache ??= readUserData(this.userId);
    return this.cache;
  }

  /** The user's display units, with optional per-call overrides. */
  async units(override: { mass?: MassUnit; distance?: DistanceUnit } = {}): Promise<Units> {
    const profile = (await this.data()).profile;
    return {
      mass: override.mass ?? profile?.units.mass ?? "kg",
      distance: override.distance ?? profile?.units.distance ?? "km",
    };
  }

  /**
   * Validate and store records through the sync path (same schemas, LWW, fresh `seq`), so the
   * user's devices receive them on their next sync. `created` lists the records this call
   * created (new ids): they are marked as MCP-written and may be undone with `delete_record`
   * within 24 hours.
   */
  async write(changes: ChangeSet, tool: string, created: { collection: CollectionName; id: string }[] = []): Promise<void> {
    try {
      const result = await writeRecords(this.userId, changes);
      if (result.rejected.length > 0) {
        throw new ToolFailure("A newer version of that record exists on one of the user's devices; nothing was changed. Read it again and retry.");
      }
    } catch (error) {
      if (error instanceof RecordValidationError) {
        throw new ToolFailure(`Credo rejected the record (${error.issue.path.join(".") || "record"}: ${error.issue.message}).`);
      }
      if (error instanceof ChangeSetError) throw new ToolFailure(`Credo rejected the change: ${error.message}`);
      throw error;
    }
    if (created.length > 0) {
      await requireDb()
        .insert(mcpWrites)
        .values(
          created.map((c) => ({
            userId: this.userId,
            collection: c.collection,
            recordId: c.id,
            principal: this.principal.principal,
            tool,
            createdAt: this.now,
          })),
        )
        .onConflictDoNothing();
    }
    this.cache = null;
  }

  /** Whether `collection/id` was created through MCP by this user within the delete window. */
  async isRecentMcpWrite(collection: CollectionName, id: string): Promise<boolean> {
    const rows = await requireDb()
      .select({ id: mcpWrites.recordId })
      .from(mcpWrites)
      .where(
        and(
          eq(mcpWrites.userId, this.userId),
          eq(mcpWrites.collection, collection),
          eq(mcpWrites.recordId, id),
          gt(mcpWrites.createdAt, this.now - DELETE_WINDOW_MS),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }
}

export type RecordOf<C extends CollectionName> = Collections[C];
