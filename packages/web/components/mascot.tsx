"use client";

import { BeamlingMascot, type BeamlingMascotProps } from "@beamling/mascot/react";

/** Beamling on the web: the resting bulb unless told otherwise, with its eyes on the pointer. */
export function Mascot({ state = "empty", ...props }: BeamlingMascotProps) {
  return <BeamlingMascot state={state} followPointer {...props} />;
}
