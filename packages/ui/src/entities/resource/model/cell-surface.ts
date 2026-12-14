import { createContext, use } from "react";
import type { CellSurface } from "./field-rules";

const CellSurfaceContext = createContext<CellSurface>("list");

export const CellSurfaceScope = CellSurfaceContext;

export function useCellSurface(): CellSurface {
  return use(CellSurfaceContext);
}
