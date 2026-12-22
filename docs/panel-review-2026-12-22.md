# Panel review, 22 Dec 2026

All 19 chart types were reviewed on the seeded Board view (25 panels), in light
and dark themes. Method: an automated check for content cut off by its panel,
a screenshot of every panel, and a read of each chart's code. The question for
each was the product's own: does it ever misrepresent its data, and can a viewer
tell what they are looking at?

## Found and fixed

Misrepresenting the data:

| Panel | Problem | Fix |
| --- | --- | --- |
| Line charts, stat sparklines | The last point was an average over a handful of devices (the window ends a few seconds behind the worker's clock, and a live device was heard from 2-10 seconds ago), so a ~65 line plunged to ~45 at its right edge. It came and went with timing. | A bucket is drawn only if at least half the reporting devices contributed (`generator.ts`). |
| Overheating by time (calendar) | Red meant "busy slice compared with the busiest", not "critical". Squares forced square, so the top row and the caption were clipped. | Colour by worst level reached; grid fits its panel; legend with real limits; renamed. |
| Charging energy per bucket (range bars) | Plain bars started at the smallest value, not zero, so a 13% spread drew as a bar shrinking to nothing. | Bars start at zero. |
| Fleet health mix (donut) | Centre read "200 devices" for a 1,200-device fleet: it counted a capped sample as the fleet. | Says "sampled" and "Sample of 200 of 1,200 devices". |
| SOC distribution (histogram) | "194 devices" read as the fleet; nothing said what the bars counted. | "194 live, sample of 1,200", a y scale and "bars: devices per band". |

Unreadable, or no way to tell what it showed:

| Panel | Problem | Fix |
| --- | --- | --- |
| Motor temperature spread (heatmap) | No value axis, no key for the shading. | Axis (highest at top) and "darker = more readings". |
| Motor temperature spread by model (box plot) | No scale, no values, no key. | Scale, each median under its name, a one-line key. |
| Motor temperature range, charging per bucket (range bars) | No scale; marks unexplained. | Scale and "dot = average, line = min to max". |
| Energy bridge | Bars with names and no numbers, in 10px text. | Each bar's value under its name (signed for changes), 12px. |
| Fleet GPS, Speed vs regen (scatter) | Coloured points with no key; no ranges. | Health legend with counts, ranges, "199 of 200 plotted; not-reporting left out". |
| Fleet signals (radar) | A polygon with no numbers. | Each axis listed with its real value and place in its range. |
| Controller temperature by model (bar) | Unlabelled threshold marks. | A legend naming each, with its value. |
| Vehicle mode, Log severity (state timeline) | Start and end times hidden below 480px, so a normal panel said nothing about when. | Always shown. |
| Stat tiles | Titles cut to "Peak...", "Motor..."; a bare "59" beside a dot. | Titles wrap to two lines; "59 silent". |
| State of health (gauge) | A bare "70-100" under the value. | "scale 70-100". |

Also: the Fault calendar panel is now "Overheating by time". A saved dashboard
keeps the old title (titles are stored in the browser); a reset or new dashboard
gets the new one.

## Known, not changed

- Snapshot charts (donut, histogram, box plot, treemap, scatters) use the first
  200 devices of the fleet, not a random 200. They now say they are a sample, but
  the sample is still not representative of the whole fleet. A fix belongs in the
  worker (aggregate across the whole fleet), not in the charts.
- Motor temperature range: the min-max band widens steadily to the right
  (61 to 127 degrees). That is the shape of the synthetic data, not a drawing fault.
- Device health funnel: stage bars rotate through four colours that mean nothing.
- Reporting uptime: the strip shows presence per period, not an uptime percentage,
  which the title implies. Its code comment is honest about this; the title is not.
- Radar: the labels drawn inside the chart are about 10px. The legend below carries
  the same names at 12px with the values.
