# 3D exercise demos

`demos.json` says which clip each exercise plays and on which body (one per exercise, to halve the
files; it matches the person in the photo where there is one). The clips are from
[talktofit-3d-exercises](https://github.com/cihataykas/talktofit-3d-exercises) (680 exercises, MIT;
some gym machines are from gym3d, also MIT). Both licences are copied to `public/demos` and must stay.

    git clone https://github.com/cihataykas/talktofit-3d-exercises /tmp/talktofit
    git -C /tmp/talktofit checkout f28f0b3
    node scripts/demos/build.mjs /tmp/talktofit

To add one: find the clip in `data/catalog.json`, **watch it**, and list it only if it is the same
movement, with the same equipment, and agrees with every cue in our catalogue. Names are not enough.
Left out for that reason: `band_row` (theirs is bent over, ours is anchored at the chest),
`front_raise` (palms down, ours thumbs up), `lateral_lunge` (trailing leg bent), `spider_curl`
(barbell), `prone_y_raise` (on a bench, Y and T), `curtsy_lunge` (loaded), `doorway_row` (with a
towel), `wrist_curl` and `reverse_wrist_curl` (forearms on the thighs), `plate_pinch` (one plate a
hand), `band_leg_curl` (both legs), `clap_push_up`, `split_squat`, `kb_deadlift`.

If a file that is already published changes, raise `VERSION` in `build.mjs`: browsers and the service
worker keep these files for good.
