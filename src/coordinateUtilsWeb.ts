export interface UtmPointWeb {
  x: number;
  y: number;
  label: string;
  roundedX: number;
  roundedY: number;
}

/**
 * Converts degrees to radians.
 */
function degToRad(deg: number): number {
  return (deg * Math.PI) / 180.0;
}

/**
 * Converts radians to degrees.
 */
function radToDeg(rad: number): number {
  return (rad * 180.0) / Math.PI;
}

/**
 * Parse text line-by-line using high-performance Regex matching the Android UTM parser.
 * Handles typos, spaces inside numbers, e.g. "X= 272327 . 200"
 */
export function parseTextForUtmWeb(text: string): UtmPointWeb[] {
  const points: UtmPointWeb[] = [];
  const lines = text.split(/\r?\n/);

  // Match X/Easting: letter X/E/East, opt spaces, opt divider(=/:), opt spaces, 6 digits with optional spacing, decimal part
  const xRegex = /(?:x|east|easting)\s*[=:]?\s*(\d[\s\d]{5,}\s*(?:\.\s*\d+)?)/i;
  // Match Y/Northing: letter Y/N/North, opt spaces, opt divider(=/:), opt spaces, 7 digits with optional spacing, decimal part
  const yRegex = /(?:y|north|northing)\s*[=:]?\s*(\d[\s\d]{6,}\s*(?:\.\s*\d+)?)/i;

  // Standard point label identifier (e.g. PT-1, Station A, STN_3, Point 5)
  const labelRegex = /(?:pt|stn|point|station|marker)\s*[-_]?\s*([a-z0-9]+)/i;

  lines.forEach((line) => {
    const xMatch = line.match(xRegex);
    const yMatch = line.match(yRegex);

    if (xMatch && yMatch) {
      try {
        // Clean up whitespaces inside the captured numbers
        const cleanXStr = xMatch[1].replace(/\s/g, "");
        const cleanYStr = yMatch[1].replace(/\s/g, "");

        const x = parseFloat(cleanXStr);
        const y = parseFloat(cleanYStr);

        if (!isNaN(x) && !isNaN(y)) {
          // Extract label on the same line or fall back
          const labelMatch = line.match(labelRegex);
          const label = labelMatch
            ? `PT-${labelMatch[1].toUpperCase()}`
            : `PT-${points.length + 1}`;

          const roundedX = Math.round(x * 1000) / 1000;
          const roundedY = Math.round(y * 1000) / 1000;

          points.push({
            x,
            y,
            label,
            roundedX,
            roundedY,
          });
        }
      } catch (e) {
        console.error("Regex parsing conversion error on line:", line, e);
      }
    }
  });

  return points;
}

/**
 * Convert UTM Zone 41N (WGS84) coordinates to Geodetic Latitude and Longitude.
 * Accurate map projection conversion algorithm 1:1 with CoordinateUtils.kt.
 */
export function convertUtmZone41NToLatLonWeb(x: number, y: number): [number, number] {
  const k0 = 0.9996;
  const a = 6378137.0; // Semi-major axis
  const f = 1.0 / 298.257223563; // Flattening
  const eSq = f * (2.0 - f);

  const e1 = (1.0 - Math.sqrt(1.0 - eSq)) / (1.0 + Math.sqrt(1.0 - eSq));

  const xOffset = x - 500000.0;
  const yOffset = y; // Northern Hemisphere false northing is 0

  const centralMeridian = degToRad(63.0); // Zone 41N is centered at 63 degrees East

  const ePrimeSq = eSq / (1.0 - eSq);

  const M = yOffset / k0;
  const mu = M / (a * (1.0 - eSq / 4.0 - (3.0 * eSq * eSq) / 64.0 - (5.0 * eSq * eSq * eSq) / 256.0));

  const phi1Rad =
    mu +
    ((3.0 * e1) / 2.0 - (27.0 * e1 * e1 * e1) / 32.0) * Math.sin(2.0 * mu) +
    ((21.0 * e1 * e1) / 16.0 - (55.0 * e1 * e1 * e1 * e1) / 32.0) * Math.sin(4.0 * mu) +
    ((151.0 * e1 * e1 * e1) / 96.0) * Math.sin(6.0 * mu) +
    ((1097.0 * e1 * e1 * e1 * e1) / 512.0) * Math.sin(8.0 * mu);

  const c1 = ePrimeSq * Math.pow(Math.cos(phi1Rad), 2);
  const t1 = Math.pow(Math.tan(phi1Rad), 2);
  const n1 = a / Math.sqrt(1.0 - eSq * Math.pow(Math.sin(phi1Rad), 2));
  const r1 = (a * (1.0 - eSq)) / Math.pow(1.0 - eSq * Math.pow(Math.sin(phi1Rad), 2), 1.5);
  const d = xOffset / (n1 * k0);

  let lat =
    phi1Rad -
    ((n1 * Math.tan(phi1Rad)) / r1) *
      ((d * d) / 2.0 -
        ((5.0 + 3.0 * t1 + 10.0 * c1 - 4.0 * c1 * c1 - 9.0 * ePrimeSq) * Math.pow(d, 4)) / 24.0 +
        ((61.0 + 90.0 * t1 + 298.0 * c1 + 45.0 * t1 * t1 - 252.0 * ePrimeSq - 3.0 * c1 * c1) *
          Math.pow(d, 6)) /
          720.0);

  let lon =
    centralMeridian +
    (d -
      ((1.0 + 2.0 * t1 + c1) * Math.pow(d, 3)) / 6.0 +
      ((5.0 - 2.0 * c1 + 28.0 * t1 - 3.0 * c1 * c1 + 8.0 * ePrimeSq + 24.0 * t1 * t1) *
        Math.pow(d, 5)) /
        120.0) /
      Math.cos(phi1Rad);

  lat = radToDeg(lat);
  lon = radToDeg(lon);

  return [lat, lon];
}

/**
 * Generate standard, valid KML string with a closed Polygon.
 */
export function generateKmlStringWeb(
  geodeticPoints: [number, number][],
  areaName: string = "Survey Boundary"
): string {
  if (geodeticPoints.length === 0) return "";

  const closedPoints = [...geodeticPoints];
  // Close polygon
  if (
    geodeticPoints.length > 1 &&
    (geodeticPoints[0][0] !== geodeticPoints[geodeticPoints.length - 1][0] ||
      geodeticPoints[0][1] !== geodeticPoints[geodeticPoints.length - 1][1])
  ) {
    closedPoints.push(geodeticPoints[0]);
  }

  // Format: longitude,latitude,altitude (space-separated entries)
  const coordinateString = closedPoints
    .map(([lat, lon]) => `${lon},${lat},0`)
    .join(" ");

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>UTM Extractor Survey Maps</name>
    <description>Generated from UTM Coordinates Extracted via ML Kit OCR</description>
    <Style id="surveyAreaStyle">
      <LineStyle>
        <color>ff0080ff</color> <!-- Bright Orange Line -->
        <width>4</width>
      </LineStyle>
      <PolyStyle>
        <color>350080ff</color> <!-- 20% Opacity Orange Fill -->
      </PolyStyle>
    </Style>
    <Placemark>
      <name>${areaName}</name>
      <styleUrl>#surveyAreaStyle</styleUrl>
      <Polygon>
        <extrude>1</extrude>
        <altitudeMode>relativeToGround</altitudeMode>
        <outerBoundaryIs>
          <LinearRing>
            <coordinates>
              ${coordinateString}
            </coordinates>
          </LinearRing>
        </outerBoundaryIs>
      </Polygon>
    </Placemark>
  </Document>
</kml>`;
}
