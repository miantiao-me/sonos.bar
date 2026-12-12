# SONOS design

## Surfaces

Use a 380 × 640 DIP solid flyout with a 288 DIP connection view. Follow [MoMA Catalog](https://artifact.cafe/a/moma-exhibition-catalog-tasteboard-hgr3l9) for the poster grid and strong type. Keep SONOS monochrome on gallery white (#F7F7F5) or near black (#101010), with color from artwork and restrained red for destructive actions. Use 16 DIP gutters, straight edges, one-pixel rules and a circular 50 DIP play control. Align the 164 DIP cover with the playback state, a two-line 26 DIP title, artist and album. Use a disc fallback at the same size and compact 108 DIP art for external inputs. The room label opens group editing when multiple rooms are present. Keep equal skip space if only one direction is available.

Use a 32 DIP hit area around 4 DIP rails with 8 × 16 DIP thumbs. The slider and switch bases are leaves in 0.4.7. Position them over the visible controls to preserve pointer, keyboard and accessibility behavior. Keep volume scoped to the selected room or group. Use the same control for seeking and signed tone settings. Use high-contrast square switches, keyboard-accessible selection menus and segmented shortcut scopes, and reserve fixed input borders on focus. Keep the cover, timestamps and action targets stable across loading and theme changes.

Selecting the current cover opens Now Playing with a 260 DIP cover, supported seek and transport actions, and queue-only shuffle and repeat. For TV and Line-In, omit transport and use a 380 × 212 detail view with the source and volume. Reserve another 40 DIP for an error and retry action. Show paused and stopped states alongside the artist or album.

Keep the player above the independently scrolling queue preview and artwork shelves. The queue heading opens the full queue. Show up to three following tracks with 38 DIP covers and durations. Selecting a track jumps to its absolute position without adding a copy. Keep nonempty collection shelves with 108 DIP covers and a persistent dark mini player on collection pages. System presents one transport per group, group volume and individual room levels. Use an icon-only menu bar item with a one-line tooltip. Align expanded notch artwork with the native header and keep the transport centered.

## Keyboard shortcuts

- Keep the speaker IP as the only required input. Leave shortcuts off by default. Only focus the panel for shortcuts when enabled. Record overrides in the panel and keep them in local storage when the host switch is off. Use the same source capabilities, target room, group volume and pending slider values as the playback controls. On item, confirmation and group editing screens, reserve panel shortcuts for Escape.
- Global playback keys are opt-in. Register only configured, unambiguous combinations with Metrix.Bar Plus. Ignore removed bindings immediately and release them on settings changes or worker stop. Unavailable shortcuts must leave the panel usable.

## Desktop widgets

- Show a read-only snapshot of the selected room. Keep the volume or muted label visible even with long room names. Use a neutral disc, TV or line-in icon when no permitted artwork is available.
- Use the same monochrome palette and square covers across all sizes. In the small square, anchor volume opposite the wordmark, pair room and status with the thumbnail and give the track two lines. On wide cards place artwork left and metadata right with a separate volume gauge below. Muting clears the gauge. Windows uses a wide small card and a square medium card.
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
