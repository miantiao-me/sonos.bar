English | [简体中文](README.zh-CN.md)

# SONOS for Metrix.Bar

Play a favorite, skip a track or adjust the volume from the menu bar. Group the kitchen with the living room to hear the same song in both. Your computer connects directly to SONOS speakers on your local network. No SONOS sign-in is required.

|                                                                                                                     Home                                                                                                                     |                                                                                                                      Large widget                                                                                                                       |                       Notch                        |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :------------------------------------------------: |
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/en-panel-dark.webp" /><source media="(prefers-color-scheme: light)" srcset="docs/en-panel-light.webp" /><img alt="SONOS Home" src="docs/en-panel-light.webp" /></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/en-widget-dark.webp" /><source media="(prefers-color-scheme: light)" srcset="docs/en-widget-light.webp" /><img alt="SONOS Large widget" src="docs/en-widget-light.webp" /></picture> | <img alt="SONOS Notch" src="docs/en-notch.webp" /> |

## Connect your first speaker

1. Connect your computer and speakers to the same local network. Download [sonos.bar](dist/sonos.bar?raw=1) and import it into [Metrix.Bar](https://metrix.bar/) 0.4.7+.
2. Find any SONOS speaker in your router’s device list. Enter its IPv4 address in **SONOS IP** in dashboard settings. Leave out the protocol and port.
3. Open the dashboard. If the speaker belongs to a group, follow the prompt to connect its coordinator. For multiple rooms, open **System → Connect speakers** to allow access to the other speakers you want to control.

**Language** follows Metrix.Bar by default. You can also choose English or Simplified Chinese.

## See what’s playing on your desktop

Add **Metrix.Bar** from your system’s widget picker. Edit the widget and select **SONOS**. The widget follows the room selected in the dashboard. Click the card to open playback controls.

|                                                                                                                                       Medium widget                                                                                                                                       |                                                                                                                                     Small widget                                                                                                                                      |
| :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/en-widget-medium-dark.webp" /><source media="(prefers-color-scheme: light)" srcset="docs/en-widget-medium-light.webp" /><img alt="SONOS Medium widget" src="docs/en-widget-medium-light.webp" width="360" /></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/en-widget-small-dark.webp" /><source media="(prefers-color-scheme: light)" srcset="docs/en-widget-small-light.webp" /><img alt="SONOS Small widget" src="docs/en-widget-small-light.webp" width="180" /></picture> |

- **Small** shows the room, playback status, volume and track at a glance.
- **Medium** gives artwork, titles and artists more space. On Windows the small card is wide and the medium card is nearly square.
- **Large** shows up to three upcoming tracks with artwork, artists and durations when available. With shuffle or repeat one enabled, the heading changes to **Queue** because playback order can differ. For radio, TV and the last track in the queue, the card focuses on what’s playing.

Your system decides when to refresh widgets. Open the dashboard for the latest playback status after changing tracks. On Linux, install the Metrix.Bar widget adapter for your desktop environment first.

## Keyboard shortcuts

Shortcuts are off by default. Enable **Keyboard shortcuts** in dashboard settings. Open **Now Playing → More → Keyboard shortcuts** or press **?** (Shift + /) in the panel.

Select **Panel** or **Global**, choose an action, then press the new combination. Esc cancels recording. Select the action again to restore its default or clear a global key. Turning shortcuts off releases the keys and keeps your choices.

These are the panel defaults. Available actions depend on the selected room, source and screen.

| Keys              | Action                                                                                  |
| ----------------- | --------------------------------------------------------------------------------------- |
| Space             | Play or pause. Stops stations that cannot pause.                                        |
| ← / →             | Previous or next track                                                                  |
| Shift + ← / →     | Go back or forward 10 seconds                                                           |
| ↑ / ↓ · M         | Raise or lower volume by 5 · Mute or unmute                                             |
| S / R             | Toggle shuffle or cycle repeat modes in the queue                                       |
| Shift + F / R / T | Play the first favorite, select the next authorized room or set a 30-minute sleep timer |
| ⌘ + 1 / 2 / 3 / 4 | Home, Now Playing, Queue or System (multiple rooms)                                     |
| ⌘ + R · Esc       | Refresh · Go back                                                                       |

Use **Ctrl** in place of **⌘** on Windows and Linux. Global shortcuts require Metrix.Bar Plus and start unassigned. You can bind playback, track changes, volume, mute, the first favorite, room switching and the sleep timer.

## Play music

Choose the heart to browse favorites or the speaker icon to switch rooms. Select the room name above the cover to group speakers. Drag the volume bar under the playback controls to adjust the selected room or group.

| To                              | How                                                                                                                                                                                              |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Play a favorite or playlist     | Select its cover on Home. Music is added to the existing queue and playback starts at the first new track. Radio stations play directly.                                                         |
| Jump to a track                 | Select a track in **Up Next** on Home or open the full queue from the section heading. Jumping never adds a second copy.                                                                         |
| Skip, seek or set a sleep timer | Select the current track cover on Home. Controls vary by source. Under **More**, choose 15, 30 or 60 minutes, enter a custom duration or turn the timer off.                                     |
| Play next or replace the queue  | Open a collection and choose **More** beside an item. **Confirming a replacement clears the current queue.** To remove one track, open **…** next to the track and choose **Remove from queue**. |
| Adjust the volume quickly       | Right-click the menu bar icon. Hover to see the title. Metrix.Bar Plus on macOS and Windows also offers playback and volume controls in the expanded notch.                                      |

## Manage your queue and playlists

- Open **…** beside a queue track to move it up or down, remove it or add it to an existing SONOS playlist.
- Use the top-right controls in Queue to save the queue as a new playlist or clear it. **Confirming a clear removes every track from the queue.**
- Open Playlists from Home and select **… → View tracks** beside a playlist to play, reorder or remove songs. Deleting an entire playlist requires confirmation.
- Go to **Now Playing → More → Music library** to browse and play tracks indexed by SONOS.

## Sound, inputs and alarms

Select **More** on Home or in Now Playing.

- **Sound** shows the supported controls for bass, treble, loudness, crossfade, night sound and speech enhancement. Choose **Apply sound settings** to save.
- **Speaker & inputs** shows the current coordinator’s model, firmware and IP address. Switch to TV or Line-In on supported speakers.
- **Alarms** uses the speaker’s local time. Add, edit, enable, disable or delete alarms. Choose the room, repeat schedule, duration, volume and whether grouped rooms should join. New alarms use the SONOS chime. Editing an existing alarm keeps its music.

## Switch rooms or play in sync

Select a room under **System** to control it. Playback in other rooms continues uninterrupted.

To play music in more rooms, open **Group rooms** beside the room already playing. Select the rooms to add and choose **Apply**. Deselect a room to remove it from the group. Use the group slider for all speakers or the slider under a room’s name for that room alone. **Volume changes take effect immediately**, even before you choose Apply.

## Troubleshooting

- **Only the player appears on Home?** Empty sections stay hidden. Add favorites or playlists in the SONOS app, then right-click the menu bar icon and choose **Refresh**. Play a favorite or playlist from the dashboard to add it to **Recently Played**.
- **Speaker unavailable?** Check whether its IP address changed and confirm your computer can reach it on port 1400. For a group, allow access to the coordinator.
- **A record icon appears instead of cover art?** Choose **Allow artwork** on Home or under **Now Playing → More**. A source icon remains visible if the speaker supplies no artwork.

## Privacy and permissions

The dashboard uses unencrypted local HTTP to read room names, playback details and your library, and to send controls. Use a trusted network. Shortcut settings, the selected room, last playback details and up to 12 recent item IDs stay on your computer.

Artwork from connected speakers loads directly. External music services receive HTTPS image requests only after you grant access. Declining artwork access leaves playback controls available. Revoke additional speaker and artwork permissions in Metrix.Bar’s dashboard privacy settings.

## License

[Apache-2.0](LICENSE)
