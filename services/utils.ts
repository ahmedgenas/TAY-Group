
import { Location } from '../types';

/**
 * deeply cleans an object to ensure it is safe for JSON.stringify and Firestore.
 * 1. Converts Dates/Timestamps to numbers.
 * 2. Removes circular references.
 * 3. Removes DOM nodes, Windows, and complex Class instances (like Leaflet Maps).
 * 4. Removes keys starting with '_'.
 * 5. Removes undefined values.
 */
export const sanitizeData = (obj: any, seen = new WeakSet()): any => {
  try {
    // 1. Handle primitives and null
    if (obj === null || typeof obj !== 'object') return obj;

    // 2. Fast-fail for known non-serializable types and DOM nodes
    if (
      obj instanceof Element ||
      obj instanceof Node ||
      (typeof Window !== 'undefined' && obj instanceof Window) ||
      (typeof Event !== 'undefined' && obj instanceof Event) ||
      (obj.nodeType && obj.nodeName) // Cross-frame DOM detection
    ) return undefined;

    // 3. Check for specific library internal markers (Leaflet, React, etc.)
    if (
      '_leaflet_id' in obj ||
      '_initHooksCalled' in obj ||
      '$$typeof' in obj ||
      '_reactInternals' in obj ||
      (obj.constructor && obj.constructor.name && ['Map', 'Layer', 'TileLayer', 'Marker', 'Icon', 'DivIcon'].includes(obj.constructor.name))
    ) return undefined;

    // 4. Handle Dates (convert to simple timestamp)
    if (obj instanceof Date) return obj.getTime();

    // 5. Handle Firestore-like objects (convert to timestamp)
    if (typeof obj.toDate === 'function') return obj.toDate().getTime();
    if (typeof obj.toMillis === 'function') return obj.toMillis();

    // 6. Circular Reference Detection
    if (seen.has(obj)) return undefined; // Drop circular references
    seen.add(obj);

    // 7. Handle Arrays
    if (Array.isArray(obj)) {
      return obj
        .map(item => sanitizeData(item, seen))
        .filter(i => i !== undefined);
    }

    // 8. Strict Prototype Check for Plain Objects
    // This filters out most class instances.
    // We allow objects with null prototype (Object.create(null)).
    const proto = Object.getPrototypeOf(obj);
    if (proto !== null && proto !== Object.prototype) {
        return undefined;
    }
    
    // 8.5 Constructor Name Check (Extra safety for minified classes)
    if (obj.constructor && obj.constructor.name !== 'Object') {
        return undefined;
    }

    // 9. Recursive Cleaning for Plain Objects
    const clean: any = {};
    for (const key in obj) {
      // Skip internal properties often denoted by '_' and 'src' if it looks suspicious (often causes circular DOM refs)
      if (Object.prototype.hasOwnProperty.call(obj, key) && !key.startsWith('_')) {
        try {
          const val = sanitizeData(obj[key], seen);
          // JSON.stringify skips 'undefined', so we filter them out here too for consistency
          if (val !== undefined) {
            clean[key] = val;
          }
        } catch (e) {
          continue; // If a specific property causes issues, skip it
        }
      }
    }
    return clean;
  } catch (err) {
    // Fail safe by returning undefined for the whole object if traversal crashes
    return undefined;
  }
};

export const getDistanceKm = (loc1: Location | undefined, loc2: Location | undefined) => {
  if (!loc1 || !loc2) return 9999;
  const R = 6371; 
  const dLat = (loc2.lat - loc1.lat) * (Math.PI / 180);
  const dLon = (loc2.lng - loc1.lng) * (Math.PI / 180);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(loc1.lat * (Math.PI / 180)) * Math.cos(loc2.lat * (Math.PI / 180)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};
