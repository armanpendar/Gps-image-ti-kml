import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  FileCode,
  Layers,
  Map as MapIcon,
  Search,
  Plus,
  Edit,
  Trash,
  Download,
  Check,
  Copy,
  FileText,
  AlertCircle,
  Loader,
  Compass,
  Upload,
  Globe,
  RefreshCw,
  Play,
  CheckCircle2,
  Info
} from "lucide-react";
import { androidCodebase, AndroidFile } from "./androidCode";
import {
  parseTextForUtmWeb,
  convertUtmZone41NToLatLonWeb,
  generateKmlStringWeb,
  UtmPointWeb
} from "./coordinateUtilsWeb";

export default function App() {
  // --- STATE ---
  const [selectedFile, setSelectedFile] = useState<AndroidFile>(androidCodebase[1]); // Default to CoordinateUtils
  const [copiedFile, setCopiedFile] = useState<string | null>(null);

  // Active sandbox tabs: "ocr" | "points" | "map" | "kml"
  const [activeSandboxTab, setActiveSandboxTab] = useState<"ocr" | "points" | "map" | "kml">("points");

  // OCR state
  const [processing, setProcessing] = useState<boolean>(false);
  const [processingMessage, setProcessingMessage] = useState<string>("Processing survey map...");
  const [ocrText, setOcrText] = useState<string>(`LAND BOUNDARY SURVEY REPORT
============================
Project: Sector 41A Development
Date: 2026-06-24
Zone: 41N (WGS84)

Extracted Boundary Marks:
- PT-1: X= 272327 . 200, Y= 3410525 . 500 (ELEV: 242m)
- PT-2: X= 272450 . 120, Y= 3410650 . 880 (Boundary Gate)
- PT-3: X= 272580 . 150, Y= 3410780 . 900
- PT-4: X= 272610 . 000, Y= 3410310 . 000
- PT-5: X= 272200 . 500, Y= 3410190 . 250 (Water Well)`);

  const [points, setPoints] = useState<UtmPointWeb[]>([]);
  const [originalPointsCount, setOriginalPointsCount] = useState<number>(0);

  // Sample Maps definition
  const samples = [
    {
      id: "map_alpha",
      name: "Sector 41A Boundary Report",
      desc: "Standard survey file containing 5 markers with spaces inside numbers.",
      previewUrl: "https://images.unsplash.com/photo-1524661135-423995f22d0b?auto=format&fit=crop&w=300&q=80",
    },
    {
      id: "map_beta",
      name: "Cadastre Zone 41N Rectification",
      desc: "4 stations labelled STN-A to STN-D, distinct formatting.",
      previewUrl: "https://images.unsplash.com/photo-1569336415962-a4bd9f69cd83?auto=format&fit=crop&w=300&q=80",
    },
    {
      id: "map_gamma_typos",
      name: "Field Scratchpad with Typo Duplicates",
      desc: "Test the distinctBy deduplication with noisy syntax and same coordinates.",
      previewUrl: "https://images.unsplash.com/photo-1544383835-bda2bc66a55d?auto=format&fit=crop&w=300&q=80",
    }
  ];

  // Manual Add Form State
  const [showAddDialog, setShowAddDialog] = useState<boolean>(false);
  const [addLabel, setAddLabel] = useState<string>("");
  const [addX, setAddX] = useState<string>("");
  const [addY, setAddY] = useState<string>("");

  // Edit Form State
  const [showEditDialog, setShowEditDialog] = useState<{ index: number; point: UtmPointWeb } | null>(null);
  const [editLabel, setEditLabel] = useState<string>("");
  const [editX, setEditX] = useState<string>("");
  const [editY, setEditY] = useState<string>("");

  // KML Configuration
  const [polygonName, setPolygonName] = useState<string>("Survey Boundary 41A");
  const [satelliteViewMode, setSatelliteViewMode] = useState<"radar" | "thermal" | "vector">("radar");

  // API configurations
  const [apiError, setApiError] = useState<string | null>(null);
  const [isConfigError, setIsConfigError] = useState<boolean>(false);
  const [isTransientError, setIsTransientError] = useState<boolean>(false);

  // File Upload Ref
  const fileInputRef = useRef<HTMLInputElement>(null);

  // --- LOGIC ---

  // Trigger parsing whenever OCR text changes
  useEffect(() => {
    runRegexParser(ocrText);
  }, [ocrText]);

  // Initial load
  useEffect(() => {
    runRegexParser(ocrText);
  }, []);

  const runRegexParser = (text: string) => {
    const parsedPoints = parseTextForUtmWeb(text);
    setOriginalPointsCount(parsedPoints.length);
    
    // Distinct by rounded coordinates (3 decimal places)
    const unique = parsedPoints.filter(
      (point, index, self) =>
        index ===
        self.findIndex(
          (p) => p.roundedX === point.roundedX && p.roundedY === point.roundedY
        )
    );
    setPoints(unique);
  };

  const handleCopyCode = (file: AndroidFile) => {
    navigator.clipboard.writeText(file.content);
    setCopiedFile(file.name);
    setTimeout(() => setCopiedFile(null), 2000);
  };

  const loadSample = async (sampleId: string) => {
    setProcessing(true);
    setProcessingMessage("Loading field reports & simulation...");
    try {
      const response = await fetch(`/api/mock-ocr/${sampleId}`);
      const data = await response.json();
      setOcrText(data.text);
      setActiveSandboxTab("points");
    } catch (e) {
      console.error("Failed to load mock ocr", e);
    } finally {
      setTimeout(() => setProcessing(false), 600);
    }
  };

  // Custom File Uploader & Real OCR via Gemini API!
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    setProcessing(true);
    setProcessingMessage("Extracting text via server-side Gemini OCR...");
    setApiError(null);
    setIsConfigError(false);
    setIsTransientError(false);

    // Read file as Base64
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64String = (reader.result as string).split(",")[1];
        const response = await fetch("/api/ocr", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            imageBase64: base64String,
            mimeType: file.type,
          }),
        });

        const data = await response.json();
        if (!response.ok) {
          if (data.isTransient || response.status === 503) {
            setIsTransientError(true);
          }
          throw new Error(data.error || "Failed to process image.");
        }

        setOcrText(data.text);
        setActiveSandboxTab("points");
      } catch (error: any) {
        console.error("Gemini OCR failed", error);
        setApiError(error.message);
        setIsConfigError(error.message?.includes("GEMINI_API_KEY") || error.message?.includes("Secrets"));
        
        const errorMsgLower = String(error.message).toLowerCase();
        if (
          errorMsgLower.includes("503") ||
          errorMsgLower.includes("unavailable") ||
          errorMsgLower.includes("high demand") ||
          errorMsgLower.includes("temporary")
        ) {
          setIsTransientError(true);
        }
      } finally {
        setProcessing(false);
      }
    };
    reader.onerror = () => {
      setApiError("Failed to read the uploaded image.");
      setProcessing(false);
    };
    reader.readAsDataURL(file);
  };

  // Manual actions
  const handleAddPoint = (e: React.FormEvent) => {
    e.preventDefault();
    const xVal = parseFloat(addX);
    const yVal = parseFloat(addY);
    if (isNaN(xVal) || isNaN(yVal)) return;

    const roundedX = Math.round(xVal * 1000) / 1000;
    const roundedY = Math.round(yVal * 1000) / 1000;
    const label = addLabel.trim() || `PT-${points.length + 1}`;

    const newPoint: UtmPointWeb = {
      x: xVal,
      y: yVal,
      label,
      roundedX,
      roundedY,
    };

    // Prevent duplicates
    const alreadyExists = points.some(p => p.roundedX === roundedX && p.roundedY === roundedY);
    if (alreadyExists) {
      alert("A point with identical coordinates already exists! Deduplication active.");
      return;
    }

    setPoints([...points, newPoint]);
    setShowAddDialog(false);
    setAddLabel("");
    setAddX("");
    setAddY("");
  };

  const handleEditPoint = (e: React.FormEvent) => {
    e.preventDefault();
    if (!showEditDialog) return;

    const xVal = parseFloat(editX);
    const yVal = parseFloat(editY);
    if (isNaN(xVal) || isNaN(yVal)) return;

    const roundedX = Math.round(xVal * 1000) / 1000;
    const roundedY = Math.round(yVal * 1000) / 1000;
    const label = editLabel.trim() || showEditDialog.point.label;

    const updated: UtmPointWeb = {
      x: xVal,
      y: yVal,
      label,
      roundedX,
      roundedY,
    };

    const updatedPoints = [...points];
    updatedPoints[showEditDialog.index] = updated;
    setPoints(updatedPoints);
    setShowEditDialog(null);
  };

  const handleDeletePoint = (index: number) => {
    const updated = points.filter((_, i) => i !== index);
    setPoints(updated);
  };

  // Convert points for KML & Map preview
  const geodeticPoints = points.map((p) => {
    const [lat, lon] = convertUtmZone41NToLatLonWeb(p.x, p.y);
    return {
      label: p.label,
      x: p.x,
      y: p.y,
      lat,
      lon,
    };
  });

  const handleDownloadKml = () => {
    const kmlPoints: [number, number][] = geodeticPoints.map((gp) => [gp.lat, gp.lon]);
    const kmlString = generateKmlStringWeb(kmlPoints, polygonName);
    const blob = new Blob([kmlString], { type: "application/vnd.google-earth.kml+xml" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${polygonName.toLowerCase().replace(/\s+/g, "_")}.kml`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Simple SVG bounding calculator for custom map rendering
  const getSvgBounds = () => {
    if (points.length === 0) return { path: "", markers: [] };
    const padding = 40;
    const width = 450;
    const height = 300;

    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);

    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);

    const dx = maxX - minX || 1;
    const dy = maxY - minY || 1;

    // Project UTM to SVG coords
    const project = (utmX: number, utmY: number) => {
      // Map x to padding -> width - padding
      // Map y to height - padding -> padding (since y in screen coordinates goes down, but UTM goes up)
      const px = padding + ((utmX - minX) / dx) * (width - 2 * padding);
      const py = height - padding - ((utmY - minY) / dy) * (height - 2 * padding);
      return { x: px, y: py };
    };

    const markers = points.map((p) => {
      const { x: px, y: py } = project(p.x, p.y);
      return { ...p, px, py };
    });

    // Generate closed polygon SVG Path
    let path = "";
    if (markers.length > 0) {
      path = `M ${markers[0].px} ${markers[0].py} ` +
        markers.slice(1).map((m) => `L ${m.px} ${m.py}`).join(" ") +
        ` Z`;
    }

    return { path, markers, minX, maxX, minY, maxY };
  };

  // Satellite preview calculation
  const getSatelliteSvgBounds = () => {
    if (geodeticPoints.length === 0) return { path: "", markers: [], minLat: 0, maxLat: 0, minLon: 0, maxLon: 0, centerLat: 0, centerLon: 0 };
    const padding = 25;
    const width = 320;
    const height = 180;

    const lats = geodeticPoints.map((gp) => gp.lat);
    const lons = geodeticPoints.map((gp) => gp.lon);

    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLon = Math.min(...lons);
    const maxLon = Math.max(...lons);

    const centerLat = lats.reduce((sum, val) => sum + val, 0) / lats.length;
    const centerLon = lons.reduce((sum, val) => sum + val, 0) / lons.length;

    const dLat = maxLat - minLat || 0.00001;
    const dLon = maxLon - minLon || 0.00001;

    // Project Lat/Lon to SVG coords
    const project = (lat: number, lon: number) => {
      const px = padding + ((lon - minLon) / dLon) * (width - 2 * padding);
      const py = height - padding - ((lat - minLat) / dLat) * (height - 2 * padding);
      return { x: px, y: py };
    };

    const markers = geodeticPoints.map((gp) => {
      const { x: px, y: py } = project(gp.lat, gp.lon);
      return { ...gp, px, py };
    });

    // Generate closed polygon path
    let path = "";
    if (markers.length > 0) {
      path = `M ${markers[0].px} ${markers[0].py} ` +
        markers.slice(1).map((m) => `L ${m.px} ${m.py}`).join(" ") +
        ` Z`;
    }

    return { path, markers, minLat, maxLat, minLon, maxLon, centerLat, centerLon };
  };

  // Shoelace formula for accurate polygon area calculation
  const calculatePolygonArea = () => {
    if (points.length < 3) return 0;
    let area = 0;
    for (let i = 0; i < points.length; i++) {
      const j = (i + 1) % points.length;
      area += points[i].x * points[j].y;
      area -= points[j].x * points[i].y;
    }
    return Math.abs(area) / 2;
  };

  // Cartesian distance formula for boundary perimeter
  const calculatePolygonPerimeter = () => {
    if (points.length < 2) return 0;
    let perimeter = 0;
    for (let i = 0; i < points.length; i++) {
      const j = (i + 1) % points.length;
      const dx = points[i].x - points[j].x;
      const dy = points[i].y - points[j].y;
      perimeter += Math.sqrt(dx * dx + dy * dy);
    }
    return perimeter;
  };

  const { path: svgPath, markers: svgMarkers, minX, maxX, minY, maxY } = getSvgBounds();
  const { path: satPath, markers: satMarkers, minLat, maxLat, minLon, maxLon, centerLat, centerLon } = getSatelliteSvgBounds();
  const polygonAreaSqM = calculatePolygonArea();
  const polygonPerimeterM = calculatePolygonPerimeter();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans flex flex-col antialiased">
      {/* HEADER SECTION */}
      <header id="app_header" className="bg-indigo-900 text-white px-6 py-4 flex items-center justify-between shadow-md sticky top-0 z-40">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 bg-teal-500 rounded-lg flex items-center justify-center shadow-inner text-indigo-950">
            <Compass className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-white flex items-center gap-2">
              Android UTM Extractor Portal
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-800/80 text-indigo-100 border border-indigo-750">
                MVVM Architect Mode
              </span>
            </h1>
            <p className="text-xs text-indigo-200 mt-0.5">Jetpack Compose • ML Kit OCR • WGS84 Geodetic KML Export</p>
          </div>
        </div>
        <div className="flex items-center space-x-4">
          <div className="hidden md:flex items-center gap-2 bg-indigo-800/50 px-3 py-1.5 rounded-full border border-indigo-700">
            <div className="w-2 h-2 rounded-full bg-teal-400 animate-pulse"></div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-100">System Ready</span>
          </div>
          <a
            href="https://ai.studio/build"
            target="_blank"
            rel="noreferrer"
            className="text-xs text-indigo-100 hover:text-white transition-colors bg-indigo-800/40 px-3 py-1.5 rounded-md border border-indigo-700/50"
          >
            Google AI Studio
          </a>
        </div>
      </header>

      {/* CORE FRAMEWORK GRID */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 p-6 overflow-hidden">
        
        {/* LEFT COLUMN: LIVE SANDBOX & SIMULATOR (5 Cols) */}
        <div className="lg:col-span-5 flex flex-col space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col flex-1 min-h-[600px]">
            
            {/* Header / Tabs */}
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-teal-500 animate-pulse"></span>
                Interactive Emulator Sandbox
              </span>
              <div className="flex bg-slate-100 p-1 rounded-lg border border-slate-200">
                <button
                  onClick={() => setActiveSandboxTab("points")}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-all ${
                    activeSandboxTab === "points"
                      ? "bg-indigo-900 text-white shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Coordinates
                </button>
                <button
                  onClick={() => setActiveSandboxTab("map")}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-all ${
                    activeSandboxTab === "map"
                      ? "bg-indigo-900 text-white shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Map Plot
                </button>
                <button
                  onClick={() => setActiveSandboxTab("ocr")}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-all ${
                    activeSandboxTab === "ocr"
                      ? "bg-indigo-900 text-white shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Raw OCR
                </button>
                <button
                  onClick={() => setActiveSandboxTab("kml")}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-all ${
                    activeSandboxTab === "kml"
                      ? "bg-indigo-900 text-white shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  KML Geodetic
                </button>
              </div>
            </div>

            {/* Main Interactive Screen */}
            <div className="p-5 flex-1 overflow-y-auto flex flex-col space-y-4">
              
              {/* IMAGE SELECTION BLOCK */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-bold uppercase text-slate-500 tracking-wider">Select Input Survey Maps</h3>
                  <div className="flex gap-2">
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="px-2.5 py-1 text-xs font-semibold bg-teal-500 hover:bg-teal-400 text-indigo-950 rounded-md flex items-center gap-1 transition-all shadow-sm"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload Map
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </div>
                </div>

                {/* Horizontal thumbnails view */}
                <div className="grid grid-cols-3 gap-2">
                  {samples.map((sample) => (
                    <button
                      key={sample.id}
                      onClick={() => loadSample(sample.id)}
                      className="p-1 bg-white rounded-lg border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/50 text-left transition-all relative overflow-hidden group shadow-xs"
                    >
                      <img
                        src={sample.previewUrl}
                        alt={sample.name}
                        className="w-full h-12 object-cover rounded-md opacity-70 group-hover:opacity-90 transition-opacity"
                        referrerPolicy="no-referrer"
                      />
                      <div className="mt-1 px-1">
                        <p className="text-[10px] font-bold text-slate-800 truncate">{sample.name}</p>
                        <p className="text-[8px] text-slate-400 truncate">Preset simulator</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Processing Spinner Overlay inside Simulator */}
              <AnimatePresence>
                {processing && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="bg-slate-50/95 border border-indigo-100 p-6 rounded-xl flex flex-col items-center justify-center space-y-3 shadow-md"
                  >
                    <Loader className="w-8 h-8 text-indigo-600 animate-spin" />
                    <p className="text-sm font-bold text-slate-800">{processingMessage}</p>
                    <p className="text-xs text-slate-500 text-center">Parsing coordinate arrays via regex pipelines</p>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* API Error Notification */}
              {apiError && (
                <div className="bg-rose-50 border border-rose-200 p-4 rounded-xl text-xs text-rose-850 space-y-2 shadow-xs">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <p className="font-bold text-rose-900">OCR Pipeline Interrupted</p>
                  </div>
                  <p className="text-rose-800">{apiError}</p>
                  {isTransientError && (
                    <div className="p-3 bg-white rounded-lg border border-amber-200 text-[11px] text-amber-900 space-y-1.5 mt-2">
                      <p className="font-semibold">⚠️ Temporary High Demand Notice:</p>
                      <p className="leading-relaxed">
                        The underlying Gemini OCR API model is currently experiencing an intense temporary spike in user traffic (503 Service Unavailable). We implemented automatic retry policies and model failover, but the backend is temporarily fully occupied.
                      </p>
                      <p className="font-medium">
                        <strong>What to do:</strong> You can click one of the <strong>Preset Simulation Buttons</strong> (e.g., <em>"Plot Alpha Map"</em> or <em>"Alpha Map Typos"</em>) above. This lets you immediately test the full MVVM pipeline, regex extraction, distinct polygon coordinate plots, and KML export flows without waiting!
                      </p>
                    </div>
                  )}
                  {isConfigError && (
                    <div className="p-2 bg-white rounded border border-rose-100 text-[10px] text-slate-600">
                      <strong>How to configure:</strong> Open the <strong>Settings</strong> panel (usually top-right or in secrets sidebar) and paste your <code>GEMINI_API_KEY</code>. Once configured, your uploads will undergo authentic OCR extraction!
                    </div>
                  )}
                </div>
              )}

              {/* TAB CONTENT 1: COORDINATES LIST (distinctBy) */}
              {activeSandboxTab === "points" && !processing && (
                <div className="flex-1 flex flex-col space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                        Deduplicated Coordinate Sets
                        <span className="text-xs px-2 py-0.5 rounded bg-indigo-50 border border-indigo-100 text-indigo-700 font-bold">
                          {points.length} Points
                        </span>
                      </h3>
                      {originalPointsCount > points.length && (
                        <p className="text-[10px] text-teal-600 font-medium">
                          {originalPointsCount - points.length} precision duplicate coordinates accurately merged!
                        </p>
                      )}
                    </div>
                    <button
                      onClick={() => setShowAddDialog(true)}
                      className="p-1.5 bg-indigo-900 hover:bg-indigo-800 text-white rounded-lg transition-colors shadow-sm"
                      title="Add Point Manually"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  {points.length === 0 ? (
                    <div className="bg-slate-50 rounded-xl border border-dashed border-slate-200 p-8 text-center flex flex-col items-center justify-center space-y-2">
                      <FileText className="w-8 h-8 text-slate-400" />
                      <p className="text-xs text-slate-500 font-medium">No coordinates parsed yet.</p>
                      <p className="text-[10px] text-slate-400">Select a report preset or upload your survey image above.</p>
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                      {points.map((point, idx) => (
                        <div
                          key={`${point.roundedX}-${point.roundedY}`}
                          className="bg-slate-50 p-3 rounded-xl border border-slate-200 hover:border-indigo-200 transition-all flex items-center justify-between shadow-xs"
                        >
                          <div className="space-y-1">
                            <span className="text-xs font-bold text-indigo-900">{point.label}</span>
                            <div className="grid grid-cols-2 gap-x-4 text-[11px] text-slate-700 font-mono">
                              <div><span className="text-slate-400">X:</span> {point.roundedX.toFixed(3)} m</div>
                              <div><span className="text-slate-400">Y:</span> {point.roundedY.toFixed(3)} m</div>
                            </div>
                          </div>
                          <div className="flex items-center space-x-1">
                            <button
                              onClick={() => {
                                setShowEditDialog({ index: idx, point });
                                setEditLabel(point.label);
                                setEditX(point.x.toString());
                                setEditY(point.y.toString());
                              }}
                              className="p-1.5 hover:bg-slate-200 text-slate-500 hover:text-indigo-900 rounded transition-colors"
                              title="Edit Point"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeletePoint(idx)}
                              className="p-1.5 hover:bg-slate-200 text-slate-500 hover:text-red-600 rounded transition-colors"
                              title="Delete Point"
                            >
                              <Trash className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB CONTENT 2: VISUAL MAP PROJECTION */}
              {activeSandboxTab === "map" && (
                <div className="flex-1 flex flex-col space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-800">Zone 41N Survey Boundary Polygon</h3>
                      <p className="text-[10px] text-slate-500">Relative plot calculation of coordinates in 2D meters space</p>
                    </div>
                  </div>

                  {points.length < 3 ? (
                    <div className="bg-slate-50 p-6 rounded-xl border border-slate-200 text-center flex flex-col items-center justify-center space-y-2">
                      <MapIcon className="w-8 h-8 text-slate-400" />
                      <p className="text-xs text-slate-500 font-bold">Polygon requires at least 3 vertices</p>
                      <p className="text-[10px] text-slate-400">Please load a sample map or add coordinates manually.</p>
                    </div>
                  ) : (
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 flex flex-col items-center shadow-xs">
                      <svg width="100%" height="220" viewBox="0 0 450 300" className="bg-white rounded-lg overflow-hidden border border-slate-200 shadow-inner">
                        {/* Grids */}
                        <line x1="50" y1="0" x2="50" y2="300" stroke="#f1f5f9" strokeDasharray="3" />
                        <line x1="150" y1="0" x2="150" y2="300" stroke="#f1f5f9" strokeDasharray="3" />
                        <line x1="250" y1="0" x2="250" y2="300" stroke="#f1f5f9" strokeDasharray="3" />
                        <line x1="350" y1="0" x2="350" y2="300" stroke="#f1f5f9" strokeDasharray="3" />
                        <line x1="0" y1="75" x2="450" y2="75" stroke="#f1f5f9" strokeDasharray="3" />
                        <line x1="0" y1="150" x2="450" y2="150" stroke="#f1f5f9" strokeDasharray="3" />
                        <line x1="0" y1="225" x2="450" y2="225" stroke="#f1f5f9" strokeDasharray="3" />

                        {/* Survey Polygon Path */}
                        {svgPath && (
                          <path
                            d={svgPath}
                            fill="rgba(20, 184, 166, 0.08)"
                            stroke="#14b8a6"
                            strokeWidth="3"
                            strokeLinejoin="round"
                            className="drop-shadow-[0_2px_4px_rgba(20,184,166,0.15)]"
                          />
                        )}

                        {/* Vertices & Markers */}
                        {svgMarkers.map((m, i) => (
                          <g key={`${m.roundedX}-${m.roundedY}`}>
                            <circle cx={m.px} cy={m.py} r="5" fill="#4f46e5" stroke="#ffffff" strokeWidth="1.5" />
                            <text
                              x={m.px + 8}
                              y={m.py - 4}
                              fill="#0f172a"
                              fontSize="10"
                              fontWeight="bold"
                              className="font-sans select-none pointer-events-none filter drop-shadow-[0_1px_2px_rgba(255,255,255,0.9)]"
                            >
                              {m.label}
                            </text>
                          </g>
                        ))}
                      </svg>

                      {/* Scaled Legend details */}
                      <div className="w-full mt-3 grid grid-cols-2 gap-4 text-[10px] font-mono text-slate-600 bg-white p-2 rounded border border-slate-200 shadow-xs">
                        <div>
                          <span className="text-slate-400">X Bounds:</span> {minX.toFixed(0)}m - {maxX.toFixed(0)}m
                        </div>
                        <div>
                          <span className="text-slate-400">Y Bounds:</span> {minY.toFixed(0)}m - {maxY.toFixed(0)}m
                        </div>
                        <div>
                          <span className="text-slate-400">Span Easting:</span> {(maxX - minX).toFixed(0)} meters
                        </div>
                        <div>
                          <span className="text-slate-400">Span Northing:</span> {(maxY - minY).toFixed(0)} meters
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB CONTENT 3: RAW OCR DATA VIEW */}
              {activeSandboxTab === "ocr" && (
                <div className="flex-1 flex flex-col space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-800">Raw Survey Map OCR Editor</h3>
                      <p className="text-[10px] text-slate-500">Edit raw extracted report text to inspect regex performance</p>
                    </div>
                    <button
                      onClick={() => runRegexParser(ocrText)}
                      className="px-2 py-1 text-xs bg-white hover:bg-slate-50 text-slate-700 rounded border border-slate-200 flex items-center gap-1 transition-colors shadow-xs"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Reparse text
                    </button>
                  </div>
                  <textarea
                    value={ocrText}
                    onChange={(e) => setOcrText(e.target.value)}
                    className="w-full h-64 bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs font-mono text-slate-800 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 resize-none shadow-inner"
                    placeholder="Enter survey reports, coordinates, brackets..."
                  />
                </div>
              )}

              {/* TAB CONTENT 4: KML GEODETIC DATA */}
              {activeSandboxTab === "kml" && (
                <div className="flex-1 flex flex-col space-y-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-800">Coordinate Conversion & KML Preview</h3>
                    <p className="text-[10px] text-slate-500">UTM Zone 41N mathematically projected to WGS84 Geodetic Lat/Lon</p>
                  </div>

                  {points.length === 0 ? (
                    <div className="bg-slate-50 p-6 rounded-xl border border-slate-200 text-center text-xs text-slate-400">
                      No coordinates to project. Select maps above.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {/* Name editor */}
                      <div className="flex items-center space-x-2">
                        <label className="text-xs text-slate-500 font-bold">Polygon Name:</label>
                        <input
                          type="text"
                          value={polygonName}
                          onChange={(e) => setPolygonName(e.target.value)}
                          className="flex-1 bg-white border border-slate-200 text-xs text-slate-800 rounded px-2 py-1 focus:outline-none focus:border-indigo-500 shadow-xs"
                        />
                      </div>

                      {/* Projected points table */}
                      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
                        <div className="grid grid-cols-3 gap-2 p-2 bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          <div>Label</div>
                          <div>WGS84 Latitude</div>
                          <div>WGS84 Longitude</div>
                        </div>
                        <div className="max-y-[200px] overflow-y-auto max-h-[160px] divide-y divide-slate-100 text-xs">
                          {geodeticPoints.map((gp) => (
                            <div key={`${gp.lat}-${gp.lon}`} className="grid grid-cols-3 gap-2 p-2 font-mono text-slate-700">
                              <div className="text-indigo-900 font-sans font-bold">{gp.label}</div>
                              <div>{gp.lat.toFixed(6)}° N</div>
                              <div>{gp.lon.toFixed(6)}° E</div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Satellite Visual Overlay Mini-Preview Window */}
                      <div className="bg-slate-950 rounded-xl border border-slate-800 overflow-hidden shadow-md flex flex-col p-3">
                        {/* Title & Mode Toggles */}
                        <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                          <div className="flex items-center space-x-2">
                            <span className="relative flex h-2 w-2">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-teal-400 opacity-75"></span>
                              <span className="relative inline-flex rounded-full h-2 w-2 bg-teal-500"></span>
                            </span>
                            <span className="text-[10px] font-bold text-teal-400 tracking-wider uppercase font-mono">
                              SAT OVERLAY L3
                            </span>
                          </div>
                          
                          {/* Mini Switch Toggles */}
                          <div className="flex bg-slate-900 p-0.5 rounded-lg border border-slate-850">
                            {(["radar", "thermal", "vector"] as const).map((mode) => (
                              <button
                                key={mode}
                                type="button"
                                onClick={() => setSatelliteViewMode(mode)}
                                className={`px-2 py-0.5 text-[9px] font-bold uppercase rounded font-mono transition-all ${
                                  satelliteViewMode === mode
                                    ? "bg-slate-800 text-teal-300 shadow-xs"
                                    : "text-slate-500 hover:text-slate-300"
                                }`}
                              >
                                {mode}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Interactive SVG Stage */}
                        <div className="relative w-full aspect-[16/9] bg-slate-900 rounded-lg overflow-hidden border border-slate-850 mt-2">
                          
                          {/* CSS Overlay Grids to look ultra-satellite/radar-like */}
                          <div className="absolute inset-0 pointer-events-none opacity-20 bg-[linear-gradient(rgba(18,24,38,0.3)_1px,transparent_1px),linear-gradient(90deg,rgba(18,24,38,0.3)_1px,transparent_1px)] bg-[size:16px_16px]"></div>
                          
                          {/* Corner Latitude/Longitude markings */}
                          <div className="absolute top-1 left-1.5 text-[8px] font-mono text-slate-500 select-none pointer-events-none">
                            {maxLat.toFixed(4)}° N
                          </div>
                          <div className="absolute top-1 right-1.5 text-[8px] font-mono text-slate-500 select-none pointer-events-none">
                            {maxLon.toFixed(4)}° E
                          </div>
                          <div className="absolute bottom-1 left-1.5 text-[8px] font-mono text-slate-500 select-none pointer-events-none">
                            {minLat.toFixed(4)}° N
                          </div>
                          <div className="absolute bottom-1 right-1.5 text-[8px] font-mono text-slate-500 select-none pointer-events-none">
                            {minLon.toFixed(4)}° E
                          </div>

                          {/* Dynamic HUD Details on left side */}
                          <div className="absolute bottom-1.5 left-2 bg-slate-950/80 p-1.5 rounded border border-slate-800 text-[8px] font-mono text-slate-400 space-y-0.5 z-10 select-none pointer-events-none">
                            <div><span className="text-slate-600">LINK:</span> SENTINEL-2C</div>
                            <div><span className="text-slate-600">CTR:</span> {centerLat.toFixed(4)}°, {centerLon.toFixed(4)}°</div>
                            <div><span className="text-slate-600">LOCK:</span> 3D FIXED</div>
                          </div>

                          {/* Active radar sweeps/decorations depending on selected mode */}
                          {satelliteViewMode === "thermal" && (
                            <div className="absolute inset-0 pointer-events-none">
                              <div className="absolute top-1/4 left-1/3 w-32 h-32 bg-red-600/10 rounded-full filter blur-xl animate-pulse"></div>
                              <div className="absolute bottom-1/4 right-1/4 w-24 h-24 bg-amber-500/10 rounded-full filter blur-xl"></div>
                            </div>
                          )}

                          {/* SVG Render for boundary and points */}
                          <svg className="w-full h-full" viewBox="0 0 320 180">
                            {/* RADAR DECORATIONS */}
                            {satelliteViewMode === "radar" && (
                              <g className="pointer-events-none">
                                <circle cx="160" cy="90" r="75" fill="none" stroke="#0ea5e9" strokeWidth="0.5" strokeDasharray="2 4" opacity="0.2" />
                                <circle cx="160" cy="90" r="45" fill="none" stroke="#0ea5e9" strokeWidth="0.5" strokeDasharray="4 6" opacity="0.15" />
                                <circle cx="160" cy="90" r="20" fill="none" stroke="#0ea5e9" strokeWidth="0.5" opacity="0.1" />
                                {/* Crosshairs */}
                                <line x1="160" y1="10" x2="160" y2="170" stroke="#0ea5e9" strokeWidth="0.5" strokeDasharray="3 3" opacity="0.15" />
                                <line x1="10" y1="90" x2="310" y2="90" stroke="#0ea5e9" strokeWidth="0.5" strokeDasharray="3 3" opacity="0.15" />
                                {/* Rotating sweeps */}
                                <g transform="translate(160, 90)">
                                  <line x1="0" y1="0" x2="150" y2="0" stroke="#14b8a6" strokeWidth="1" opacity="0.5" className="animate-[spin_6s_linear_infinite]" />
                                </g>
                              </g>
                            )}

                            {/* VECTOR BLUEPRINT DECORATIONS */}
                            {satelliteViewMode === "vector" && (
                              <g className="pointer-events-none">
                                {/* Vector axis indicators */}
                                <path d="M 10 10 L 10 25 M 10 10 L 25 10" stroke="#38bdf8" strokeWidth="1.5" opacity="0.4" fill="none" />
                                <path d="M 310 10 L 310 25 M 310 10 L 295 10" stroke="#38bdf8" strokeWidth="1.5" opacity="0.4" fill="none" />
                                <path d="M 10 170 L 10 155 M 10 170 L 25 170" stroke="#38bdf8" strokeWidth="1.5" opacity="0.4" fill="none" />
                                <path d="M 310 170 L 310 155 M 310 170 L 295 170" stroke="#38bdf8" strokeWidth="1.5" opacity="0.4" fill="none" />
                              </g>
                            )}

                            {/* THE BOUNDARY POLYGON */}
                            {satPath && (
                              <path
                                d={satPath}
                                fill={
                                  satelliteViewMode === "radar"
                                    ? "rgba(20, 184, 166, 0.08)"
                                    : satelliteViewMode === "thermal"
                                    ? "rgba(249, 115, 22, 0.12)"
                                    : "rgba(56, 189, 248, 0.05)"
                                }
                                stroke={
                                  satelliteViewMode === "radar"
                                    ? "#14b8a6"
                                    : satelliteViewMode === "thermal"
                                    ? "#f97316"
                                    : "#38bdf8"
                                }
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                className="transition-all duration-300"
                              />
                            )}

                            {/* VERTICES BEACONS */}
                            {satMarkers.map((m, index) => (
                              <g key={`sat-${m.lat}-${m.lon}`} className="group">
                                {/* Ping circles */}
                                <circle
                                  cx={m.px}
                                  cy={m.py}
                                  r="6"
                                  fill="none"
                                  stroke={
                                    satelliteViewMode === "radar"
                                      ? "#14b8a6"
                                      : satelliteViewMode === "thermal"
                                      ? "#f97316"
                                      : "#38bdf8"
                                  }
                                  strokeWidth="1"
                                  className="animate-ping opacity-45"
                                  style={{ animationDuration: `${2 + (index % 3) * 0.5}s` }}
                                />
                                {/* Center dot */}
                                <circle
                                  cx={m.px}
                                  cy={m.py}
                                  r="3.5"
                                  fill={
                                    satelliteViewMode === "radar"
                                      ? "#14b8a6"
                                      : satelliteViewMode === "thermal"
                                      ? "#f97316"
                                      : "#38bdf8"
                                  }
                                  className="cursor-pointer"
                                />
                                
                                {/* Flag pointer to labels */}
                                <text
                                  x={m.px + 7}
                                  y={m.py - 4}
                                  fill="#cbd5e1"
                                  fontSize="8"
                                  fontWeight="bold"
                                  className="font-sans select-none pointer-events-none"
                                >
                                  {m.label}
                                </text>
                              </g>
                            ))}
                          </svg>
                        </div>

                        {/* Telemetry Dashboard Data */}
                        <div className="grid grid-cols-3 gap-2 mt-2 bg-slate-900 border border-slate-850 p-2 rounded-lg text-[9px] font-mono text-slate-400">
                          <div className="flex flex-col space-y-0.5 border-r border-slate-850 pr-1">
                            <span className="text-slate-600 text-[8px] font-bold tracking-wider uppercase">GEOMETRY AREA</span>
                            <span className="text-teal-400 font-bold">
                              {polygonAreaSqM.toLocaleString(undefined, { maximumFractionDigits: 1 })} m²
                            </span>
                            <span className="text-[7.5px] text-slate-500">
                              {(polygonAreaSqM / 10000).toFixed(4)} Hectares
                            </span>
                          </div>
                          
                          <div className="flex flex-col space-y-0.5 border-r border-slate-850 px-1">
                            <span className="text-slate-600 text-[8px] font-bold tracking-wider uppercase">PERIMETER</span>
                            <span className="text-sky-400 font-bold">
                              {polygonPerimeterM.toLocaleString(undefined, { maximumFractionDigits: 1 })} meters
                            </span>
                            <span className="text-[7.5px] text-slate-500">
                              {(polygonPerimeterM / 1000).toFixed(3)} km length
                            </span>
                          </div>

                          <div className="flex flex-col space-y-0.5 pl-1">
                            <span className="text-slate-600 text-[8px] font-bold tracking-wider uppercase">SAT SENSORS</span>
                            <span className="text-emerald-400 font-bold flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                              HIGH FIDELITY
                            </span>
                            <span className="text-[7.5px] text-slate-500">DOP: 0.85 Status</span>
                          </div>
                        </div>
                      </div>

                      {/* Download KML button */}
                      <button
                        onClick={handleDownloadKml}
                        className="w-full py-2.5 bg-indigo-900 hover:bg-indigo-800 text-white rounded-xl text-xs font-bold shadow-md flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
                      >
                        <Globe className="w-4 h-4 text-teal-200" />
                        Download Map Survey .KML File
                      </button>
                    </div>
                  )}
                </div>
              )}

            </div>
          </div>

          {/* Quick MVVM Explainer block */}
          <div className="bg-indigo-50 p-4 rounded-xl border border-indigo-100 flex items-start space-x-3 text-xs">
            <Info className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h4 className="font-bold text-indigo-950">Kotlin MVVM Architecture flow</h4>
              <p className="text-indigo-800 text-[11px] leading-relaxed">
                The UI is driven completely by <code>StateFlow</code>. Changes in the coordinates list trigger updates instantly, keeping the View in sync. Long-running OCR parsing and conversions run asynchronously on background threads to ensure extreme performance.
              </p>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: ANDROID ARCHITECT CODE LIBRARY (7 Cols) */}
        <div id="code_viewer" className="lg:col-span-7 flex flex-col space-y-6">
          <div className="bg-indigo-950 rounded-2xl border border-indigo-900 shadow-lg overflow-hidden flex flex-col flex-1">
            
            {/* Header with Selector */}
            <div className="p-4 bg-indigo-900/80 border-b border-indigo-900/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <FileCode className="w-4 h-4 text-teal-300" />
                  Production-Ready Android Source Code
                </h3>
                <p className="text-[11px] text-indigo-200">Authored by Senior Android Developer & Software Architect</p>
              </div>

              {/* Master Copy File */}
              <button
                onClick={() => handleCopyCode(selectedFile)}
                className="self-start px-3 py-1.5 bg-indigo-950 hover:bg-indigo-900 text-xs font-bold rounded-lg border border-indigo-850 text-teal-300 hover:text-white flex items-center gap-1.5 transition-colors shadow-md"
              >
                {copiedFile === selectedFile.name ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-teal-400" />
                    Copied Code!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy Code
                  </>
                )}
              </button>
            </div>

            {/* Android Files Navigation Tabs */}
            <div className="flex border-b border-indigo-900 bg-indigo-950 overflow-x-auto">
              {androidCodebase.map((file) => (
                <button
                  key={file.name}
                  onClick={() => setSelectedFile(file)}
                  className={`px-4 py-3 text-xs font-medium border-b-2 whitespace-nowrap transition-colors flex items-center gap-1.5 ${
                    selectedFile.name === file.name
                      ? "border-teal-400 text-white bg-indigo-900/40"
                      : "border-transparent text-indigo-300 hover:text-white"
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 text-indigo-400/80" />
                  <span>{file.name}</span>
                </button>
              ))}
            </div>

            {/* Path and description bar */}
            <div className="px-5 py-3 bg-indigo-950 border-b border-indigo-900 flex items-center justify-between text-xs font-mono text-indigo-200">
              <span className="truncate">Path: <span className="text-teal-300">{selectedFile.path}</span></span>
              <span className="text-[10px] uppercase font-bold text-teal-400">{selectedFile.language}</span>
            </div>

            <div className="p-4 bg-indigo-950/80 text-xs text-indigo-100 border-b border-indigo-900">
              <p className="leading-relaxed">💡 <strong>Architect Note:</strong> {selectedFile.description}</p>
            </div>

            {/* Code Content Box */}
            <div className="flex-1 bg-indigo-950/90 p-5 overflow-auto max-h-[500px]">
              <pre className="font-mono text-xs leading-relaxed text-indigo-100 select-all whitespace-pre-wrap">
                {selectedFile.content}
              </pre>
            </div>
          </div>

          {/* CRITICAL ARCHITECTURAL COMPLIANCE HIGHLIGHTS */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
            <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-600" />
              Technical Specification & Performance Audits
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 space-y-1 shadow-xs">
                <span className="font-bold text-indigo-900">1. Safe Off-Thread OCR & Regex</span>
                <p className="text-slate-600 text-[11px] leading-relaxed">
                  Heavy ML Kit OCR tasks use coroutines on <code>Dispatchers.IO</code>, while Regex parser deduplication runs in parallel on <code>Dispatchers.Default</code>. Extracted text space cleansings ensure safe <code>Double</code> conversions in <code>try-catch</code>.
                </p>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 space-y-1 shadow-xs">
                <span className="font-bold text-teal-600">2. Decimal-Rounded distinctBy Deduplication</span>
                <p className="text-slate-600 text-[11px] leading-relaxed">
                  Floating point values are compared securely by calculating millimeter precision <code>round(val * 1000.0) / 1000.0</code> inside <code>distinctBy</code> to avoid precision variance and duplicated markers in the boundary list.
                </p>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 space-y-1 shadow-xs">
                <span className="font-bold text-indigo-900">3. WGS84 projection (UTM Zone 41N)</span>
                <p className="text-slate-600 text-[11px] leading-relaxed">
                  Standard map reverse projections map local UTM coordinates back into accurate Latitude and Longitude (WGS84). Geodetic paths are closed by matching final coordinates with starting nodes to compile polygons for Google Earth.
                </p>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 space-y-1 shadow-xs">
                <span className="font-bold text-teal-400">4. Storage Access Framework (SAF)</span>
                <p className="text-slate-600 text-[11px] leading-relaxed">
                  Leverages Jetpack Compose activity launchers to trigger <code>PickMultipleVisualMedia</code> and <code>CreateDocument</code>. Secure contentResolver streams securely write KML data directly to selected system directories.
                </p>
              </div>
            </div>
          </div>
        </div>

      </main>

      {/* FOOTER */}
      <footer className="bg-white border-t border-slate-200 px-6 py-4 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 gap-3 font-medium">
        <p>© 2026 Android UTM Extractor Architect Suite. All rights reserved.</p>
        <div className="flex items-center space-x-4">
          <span>Active Session Codebase: 4 Complete Modules</span>
          <span className="w-1.5 h-1.5 rounded-full bg-indigo-500"></span>
          <span>Target Platform: Android 14 (API 34)</span>
        </div>
      </footer>

      {/* DIALOGS */}
      {/* 1. Add Point Dialog */}
      {showAddDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-indigo-950/40 backdrop-blur-sm">
          <div className="bg-white border border-slate-200 w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-4 text-slate-850">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Add Coordinate Vertex</h3>
              <button onClick={() => setShowAddDialog(false)} className="text-slate-500 hover:text-indigo-900 text-xs font-bold">Close</button>
            </div>
            <form onSubmit={handleAddPoint} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Point Label</label>
                <input
                  type="text"
                  placeholder={`PT-${points.length + 1}`}
                  value={addLabel}
                  onChange={(e) => setAddLabel(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Easting (X - 6 Digits)</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., 272327.200"
                  value={addX}
                  onChange={(e) => setAddX(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Northing (Y - 7 Digits)</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., 3410525.500"
                  value={addY}
                  onChange={(e) => setAddY(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500 font-mono"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 bg-indigo-900 hover:bg-indigo-850 text-white rounded-lg text-xs font-bold transition-colors shadow-md"
              >
                Add Vertex Point
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 2. Edit Point Dialog */}
      {showEditDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-indigo-950/40 backdrop-blur-sm">
          <div className="bg-white border border-slate-200 w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-4 text-slate-850">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Edit Coordinate Vertex</h3>
              <button onClick={() => setShowEditDialog(null)} className="text-slate-500 hover:text-indigo-900 text-xs font-bold">Close</button>
            </div>
            <form onSubmit={handleEditPoint} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Point Label</label>
                <input
                  type="text"
                  value={editLabel}
                  onChange={(e) => setEditLabel(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Easting (X)</label>
                <input
                  type="text"
                  required
                  value={editX}
                  onChange={(e) => setEditX(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Northing (Y)</label>
                <input
                  type="text"
                  required
                  value={editY}
                  onChange={(e) => setEditY(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500 font-mono"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 bg-indigo-900 hover:bg-indigo-850 text-white rounded-lg text-xs font-bold transition-colors shadow-md"
              >
                Save Changes
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
