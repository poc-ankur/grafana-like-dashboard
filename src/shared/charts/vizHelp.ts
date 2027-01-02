/**
 * How to read each chart type, in one or two sentences. Shown in Help and in the
 * expanded panel, from this one record. A Record over every VizId, so a new
 * chart type does not compile until someone has said how to read it.
 *
 * Limits and units are never quoted here: they belong to a panel, and the
 * expanded panel lists its own.
 */

import type { VizId } from "./vizIds";

export const VIZ_HELP: Record<VizId, string> = {
  timeseries: "Time runs left to right and the value goes up the side. Dashed lines across the chart are its limits. A small ring marks an unusual value: one far from that line's own average.",
  stat: "The large number is the latest value. The small line is how it got there over the chosen time range, and the arrow is the change since the start of it.",
  bar: "One bar per group, longest first, showing each group's latest value. The marks across the bars are the limits.",
  table: "One row per device with its latest reading. Devices that have stopped reporting come first. Select a device to see the whole dashboard for that device alone.",
  stateTimeline: "Each block is a state, and its length is how long the state lasted. Striped blocks are the states that mean trouble.",
  gauge: "The filled part of the arc is the latest value on the field's full scale. The dots on the arc are the limits, and the arc turns amber or red once a limit is passed.",
  histogram: "Devices grouped by their latest value. A tall bar means many devices share that value, and bars far from the rest are the ones to look at. Upright lines are its limits.",
  donut: "Each slice is a share of the devices. Grouped by health, it includes the devices that are not reporting.",
  boxPlot: "The box holds the middle half of the devices and the line inside it is the median. The thin lines reach out to the rest. A longer box means devices differ more. Dashed lines across the chart are its limits.",
  heatmap: "Time runs left to right and the value goes up the side. A stronger colour means more readings landed there.",
  rangeBars: "Each bar runs from the lowest to the highest reading in that slice of time, with the average marked. A tall bar means devices differed widely.",
  uptimeStrip: "The time range cut into 24 slices. A filled slice means at least one device reported in it. It does not mean that every device did.",
  funnel: "How many devices are in the fleet, then reporting, then within limits, then healthy. Counts marked ≈ are estimated from a sample.",
  treemap: "A larger tile is a larger share of the total. It is built from a sample of devices, so compare the tiles and do not read them as exact totals.",
  calendar: "Each square is a slice of the time range, oldest first. Amber means a warning limit was passed in it, and red a critical one.",
  energyBridge: "Starts at the previous period's total, adds or takes away each group's change, and ends at this period's total. Colour shows up or down, not good or bad.",
  bubbleScatter: "One dot per device, placed by two readings at once and coloured by its health. Dots away from the crowd behave differently from the rest. Dashed upright lines are the limits of the reading along the bottom.",
  radar: "Each spoke is a reading on its own scale, so compare the shapes and not the distances. The lighter shape is the previous period.",
  map: "Each marker is a device, coloured by its reading. A hollow ring is a device that is not reporting, at the last place it was seen.",
};
