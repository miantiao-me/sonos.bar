# SONOS design

## Surfaces

The 380 × 640 flyout opens on Home. Show nonempty artwork shelves and one persistent dark mini player. Below Favorites, show up to three upcoming queue tracks with 44 DIP covers and durations. The heading opens the queue. A track jumps to its absolute position without adding another copy. Each shelf heading opens the collection. With multiple rooms, Home and System share bottom navigation. System presents one transport per group, group volume and individual room levels. The mini player opens Now Playing. Show paused and stopped states alongside the artist or album. For TV and Line-In, use a 380 × 212 panel with a source icon and volume controls. Reserve another 40 DIP for an error and retry action. Show seek and transport actions only when supported, and reserve shuffle and repeat for queue playback.

Use white and near-black native themes, 16 DIP outer insets, 108 DIP shelf covers and a 260 DIP playback cover. Artwork supplies color. Use a neutral icon when artwork is missing or unavailable. Use an icon-only menu bar item with a one-line tooltip. Align expanded notch artwork with the native header and reserve equal space for both skip directions when one is unavailable.

## Keyboard shortcuts

- Keep the speaker IP as the only required input. Leave shortcuts off by default. Only focus the panel for shortcuts when enabled. Record overrides in the panel and keep them in local storage when the host switch is off. Use the same source capabilities, target room, group volume and pending slider values as the playback controls. On item, confirmation and group editing screens, reserve panel shortcuts for Escape.
- Global playback keys are opt-in. Register only configured, unambiguous combinations with Metrix.Bar Plus. Ignore removed bindings immediately and release them on settings changes or worker stop. Unavailable shortcuts must leave the panel usable.

## Desktop widgets

- Show a read-only snapshot of the selected room. Keep the volume or muted label visible even with long room names. Use a neutral disc, TV or line-in icon when no permitted artwork is available.
- In the small square, keep status below the room name and give the track two lines. Use a horizontal layout for medium cards. Windows uses a wide small card and a square medium card.
- On large cards, show up to three following tracks with available artist, artwork and duration. Center the current source when the queue ends or the snapshot is out of sync. Do not animate playback progress or display interactive controls.

## Speaker tools

- Load sound settings, input information, alarms and music library pages on demand. Omit unsupported controls. Read a fresh alarm before updating or deleting it. Preserve its original source metadata and custom recurrence.
- Validate queue and playlist edits against the displayed revision and track identity. Queue positions are one-based. Saved playlist positions are zero-based. Require a separate confirmation to clear the queue, delete a playlist or delete an alarm.
- While a playback surface is expanded, sync after five seconds without a fresh snapshot. Collapse stops the extra timer. Use the normal 15-second host schedule in the background.

## State and control

- The configured IPv4 address is the topology entry point. Ignore invisible bonded devices. Resolve a selected room against the current topology and network grants before contacting the coordinator. Only a user gesture can request new origins. Keep HTTPS artwork grants separate from speaker grants.
- Send transport and queue operations to the coordinator. Group controls use GroupRenderingControl. Individual controls use RenderingControl. Room selection never changes membership. Re-read membership before applying a group edit.
- Play a container by inserting it and seeking to the first track reported by the speaker. Only a confirmed replacement clears the queue. Check the track URI and queue update ID before removal. Multi-command speaker operations are not atomic. Refresh after a partial failure before continuing.
- Advance library pages by the raw SONOS row count, including shortcuts with no playable URI. Keep queue positions absolute. Home and the large widget share a three-track preview anchored to the active track even when the panel is browsing another page. Label the preview as Queue when shuffle or repeat-one makes playback order uncertain.
- Invalidate both queue views across mutations. After a partial failure, read the speaker state again without replaying the write. Dismiss the confirmation so a retry cannot repeat a destructive action.
- Keep the last confirmed playback snapshot under the existing per-speaker key. Ignore stale polls after a command or configuration change. Refresh on expansion and after commands. Cache library pages for five minutes and store only item IDs for recent playback. Never use a real speaker address in fixtures.
