import { RWANDA_LOCATIONS } from './rwandaLocations';

// Flat, sorted list of district names from the province → district tree
export const RWANDA_DISTRICTS: string[] = Object.values(RWANDA_LOCATIONS)
  .flatMap((districts) => Object.keys(districts))
  .sort((a, b) => a.localeCompare(b));
