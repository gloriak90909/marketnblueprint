import { useSyncExternalStore } from "react";
import { subscribe, getState, PATHS } from "../router";
export function usePathname() { return PATHS[useSyncExternalStore(subscribe, getState).view]; }
