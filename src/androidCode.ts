export interface AndroidFile {
  name: string;
  language: "kotlin" | "groovy" | "json";
  path: string;
  description: string;
  content: string;
}

export const androidCodebase: AndroidFile[] = [
  {
    name: "build.gradle.kts",
    language: "kotlin",
    path: "app/build.gradle.kts",
    description: "App-level Gradle configuration defining Jetpack Compose, Material 3, and Google ML Kit Text Recognition dependencies.",
    content: `plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
}

android {
    namespace = "com.survey.utmextractor"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.survey.utmextractor"
        minSdk = 26
        targetSdk = 34
        versionCode = 1
        versionName = "1.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        vectorDrawables {
            useSupportLibrary = true
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        compose = true
    }
    composeOptions {
        kotlinCompilerExtensionVersion = "1.5.8"
    }
    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    // AndroidX Core & Lifecycle
    implementation("androidx.core:core-ktx:1.12.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.7.0")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.7.0")

    // Jetpack Compose & Material 3
    implementation(platform("androidx.compose:compose-bom:2024.02.00"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.8.2")

    // Google ML Kit - On-Device Text Recognition
    implementation("com.google.mlkit:text-recognition:16.0.0")

    // Coil (Image Loading library for thumbnails)
    implementation("io.coil-kt:coil-compose:2.5.0")

    // Coroutines
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.7.3")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.7.3")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.7.3")

    // Testing
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test.ext:junit:1.1.5")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.5.1")
    androidTestImplementation(platform("androidx.compose:compose-bom:2024.02.00"))
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
    debugImplementation("androidx.compose.ui:ui-tooling")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}`
  },
  {
    name: "CoordinateUtils.kt",
    language: "kotlin",
    path: "app/src/main/java/com/survey/utmextractor/utils/CoordinateUtils.kt",
    description: "Thread-safe UTM parser featuring robust Regex handling of typos, WGS84 Zone 41N conversion, and valid closed-polygon KML exporter.",
    content: `package com.survey.utmextractor.utils

import android.util.Log
import kotlin.math.*

/**
 * Data class representing a parsed UTM coordinate point.
 */
data class UtmPoint(
    val x: Double,
    val y: Double,
    val label: String = ""
) {
    // Round to 3 decimal places (mm precision) to ensure safe, precise deduplication
    val roundedX: Double get() = (x * 1000.0).roundToLong() / 1000.0
    val roundedY: Double get() = (y * 1000.0).roundToLong() / 1000.0
}

object CoordinateUtils {
    private const val TAG = "CoordinateUtils"

    /**
     * Parse text line-by-line using high-performance Regex.
     * Handles typical OCR output artifacts, double-spaces, and floating points like "X= 272327 . 200"
     */
    fun parseTextForUtm(text: String): List<UtmPoint> {
        val points = mutableListOf<UtmPoint>()
        val lines = text.lines()

        // Match X/Easting: letter X/E/East, opt spaces, opt divider(=/:), opt spaces, 6 digits with optional spacing, decimal part
        val xRegex = Regex("""(?i)\b(?:x|east|easting)\s*[=:]?\s*(\d[\s\d]{5,}\s*(?:\.\s*\d+)?)""")
        // Match Y/Northing: letter Y/N/North, opt spaces, opt divider(=/:), opt spaces, 7 digits with optional spacing, decimal part
        val yRegex = Regex("""(?i)\b(?:y|north|northing)\s*[=:]?\s*(\d[\s\d]{6,}\s*(?:\.\s*\d+)?)""")

        // Standard point or station label identifier (e.g. PT-1, Station A, STN_3, Point 5)
        val labelRegex = Regex("""(?i)\b(pt|stn|point|station|marker)\s*[-_]?\s*([a-z0-9]+)""")

        for ((index, line) in lines.withIndex()) {
            val xMatch = xRegex.find(line)
            val yMatch = yRegex.find(line)

            if (xMatch != null && yMatch != null) {
                try {
                    // Clean up whitespaces inside the captured numbers
                    val cleanXStr = xMatch.groupValues[1].replace("\\s".toRegex(), "")
                    val cleanYStr = yMatch.groupValues[1].replace("\\s".toRegex(), "")

                    val x = cleanXStr.toDouble()
                    val y = cleanYStr.toDouble()

                    // Try extracting a label on the same line, fallback to automatic index label
                    val labelMatch = labelRegex.find(line)
                    val label = if (labelMatch != null) {
                        "\${labelMatch.groupValues[1].uppercase()}-\${labelMatch.groupValues[2]}"
                    } else {
                        "PT-\${points.size + 1}"
                    }

                    points.add(UtmPoint(x, y, label))
                } catch (e: NumberFormatException) {
                    Log.e(TAG, "Number format error in line \${index + 1}: \${line}", e)
                    // Safely skip this line per parsing requirements
                }
            }
        }
        return points
    }

    /**
     * Convert UTM Zone 41N (WGS84) coordinates to Geodetic Latitude and Longitude.
     * Uses the standard, precise map projection reverse calculation equations.
     */
    fun convertUtmZone41NToLatLon(x: Double, y: Double): Pair<Double, Double> {
        val k0 = 0.9996
        val a = 6378137.0 // WGS84 Semi-major axis
        val f = 1.0 / 298.257223563 // WGS84 Flattening
        val eSq = f * (2.0 - f)
        
        val e1 = (1.0 - sqrt(1.0 - eSq)) / (1.0 + sqrt(1.0 - eSq))
        
        // Offset UTM False Easting (500,000m)
        val xOffset = x - 500000.0
        val yOffset = y // Northern Hemisphere, false northing is 0
        
        // Zone 41 central meridian is 63 degrees East
        val centralMeridian = 63.0 * PI / 180.0
        
        val ePrimeSq = eSq / (1.0 - eSq)
        
        val M = yOffset / k0
        val mu = M / (a * (1.0 - eSq / 4.0 - 3.0 * eSq * eSq / 64.0 - 5.0 * eSq * eSq * eSq / 256.0))
        
        val phi1Rad = mu + (3.0 * e1 / 2.0 - 27.0 * e1 * e1 * e1 / 32.0) * sin(2.0 * mu) +
                (21.0 * e1 * e1 / 16.0 - 55.0 * e1 * e1 * e1 * e1 / 32.0) * sin(4.0 * mu) +
                (151.0 * e1 * e1 * e1 / 96.0) * sin(6.0 * mu) +
                (1097.0 * e1 * e1 * e1 * e1 / 512.0) * sin(8.0 * mu)
                
        val c1 = ePrimeSq * cos(phi1Rad).pow(2)
        val t1 = tan(phi1Rad).pow(2)
        val n1 = a / sqrt(1.0 - eSq * sin(phi1Rad).pow(2))
        val r1 = a * (1.0 - eSq) / (1.0 - eSq * sin(phi1Rad).pow(2)).pow(1.5)
        val d = xOffset / (n1 * k0)
        
        var lat = phi1Rad - (n1 * tan(phi1Rad) / r1) * (
                d * d / 2.0 - 
                (5.0 + 3.0 * t1 + 10.0 * c1 - 4.0 * c1 * c1 - 9.0 * ePrimeSq) * d.pow(4) / 24.0 +
                (61.0 + 90.0 * t1 + 298.0 * c1 + 45.0 * t1 * t1 - 252.0 * ePrimeSq - 3.0 * c1 * c1) * d.pow(6) / 720.0
        )
        
        var lon = centralMeridian + (
                d - 
                (1.0 + 2.0 * t1 + c1) * d.pow(3) / 6.0 +
                (5.0 - 2.0 * c1 + 28.0 * t1 - 3.0 * c1 * c1 + 8.0 * ePrimeSq + 24.0 * t1 * t1) * d.pow(5) / 120.0
        ) / cos(phi1Rad)
        
        // Convert radians to degrees
        lat = lat * 180.0 / PI
        lon = lon * 180.0 / PI
        
        return Pair(lat, lon)
    }

    /**
     * Generate standard, valid KML string with a closed Polygon from geodetic coordinates.
     */
    fun generateKmlString(geodeticPoints: List<Pair<Double, Double>>, areaName: String = "Survey Boundary"): String {
        if (geodeticPoints.isEmpty()) return ""

        val closedPoints = geodeticPoints.toMutableList()
        // KML requires the polygon boundary to close (first point matches last point)
        if (geodeticPoints.size > 1 && geodeticPoints.first() != geodeticPoints.last()) {
            closedPoints.add(geodeticPoints.first())
        }

        // Format: longitude,latitude,altitude (space-separated entries)
        val coordinateString = closedPoints.joinToString(" ") { (lat, lon) ->
            "\$lon,\$lat,0"
        }

        return """
            <?xml version="1.0" encoding="UTF-8"?>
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
                  <name>$areaName</name>
                  <styleUrl>#surveyAreaStyle</styleUrl>
                  <Polygon>
                    <extrude>1</extrude>
                    <altitudeMode>relativeToGround</altitudeMode>
                    <outerBoundaryIs>
                      <LinearRing>
                        <coordinates>
                          $coordinateString
                        </coordinates>
                      </LinearRing>
                    </outerBoundaryIs>
                  </Polygon>
                </Placemark>
              </Document>
            </kml>
        """.trimIndent()
    }
}`
  },
  {
    name: "MainViewModel.kt",
    language: "kotlin",
    path: "app/src/main/java/com/survey/utmextractor/ui/MainViewModel.kt",
    description: "Handles asynchronous on-device ML Kit OCR task off the Main Thread, coordinates round-based distinct deduplication, and provides item edits/deletions.",
    content: `package com.survey.utmextractor.ui

import android.content.Context
import android.net.Uri
import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import com.survey.utmextractor.utils.CoordinateUtils
import com.survey.utmextractor.utils.UtmPoint
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import java.io.BufferedWriter
import java.io.OutputStreamWriter

sealed interface UiState {
    object Idle : UiState
    object Processing : UiState
    data class Success(val points: List<UtmPoint>) : UiState
    data class Error(val message: String) : UiState
}

class MainViewModel : ViewModel() {
    private val TAG = "MainViewModel"

    private val _uiState = MutableStateFlow<UiState>(UiState.Idle)
    val uiState: StateFlow<UiState> = _uiState.asStateFlow()

    private val _selectedUris = MutableStateFlow<List<Uri>>(emptyList())
    val selectedUris: StateFlow<List<Uri>> = _selectedUris.asStateFlow()

    // Internal full list of extracted coordinates
    private val allExtractedPoints = mutableListOf<UtmPoint>()

    /**
     * Process multiple local image URIs asynchronously for OCR and UTM coordinate parsing.
     * Guarantees all IO operations and heavy calculations run off the Main Thread.
     */
    fun processImages(context: Context, uris: List<Uri>) {
        _selectedUris.value = uris
        if (uris.isEmpty()) return

        _uiState.value = UiState.Processing

        viewModelScope.launch(Dispatchers.IO) {
            try {
                val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
                val newPoints = mutableListOf<UtmPoint>()

                for (uri in uris) {
                    try {
                        val image = InputImage.fromFilePath(context, uri)
                        // Await task completion asynchronously using coroutine play-services integration
                        val textResult = recognizer.process(image).await()
                        
                        // Parse coordinates from text on the highly performant Default dispatcher
                        val parsed = withContext(Dispatchers.Default) {
                            CoordinateUtils.parseTextForUtm(textResult.text)
                        }
                        newPoints.addAll(parsed)
                    } catch (e: Exception) {
                        Log.e(TAG, "Failed to run OCR for image URI: \$uri", e)
                        // Skip faulty image and proceed to avoid crashing applet
                    }
                }

                // Add points and run deduplication
                allExtractedPoints.clear()
                allExtractedPoints.addAll(newPoints)

                deduplicateAndEmit()

            } catch (globalException: Exception) {
                Log.e(TAG, "Global OCR Processing error", globalException)
                _uiState.value = UiState.Error("OCR parsing failed: \${globalException.localizedMessage}")
            }
        }
    }

    /**
     * Accurate decimal-rounded distinct deduplication.
     * Prevents floating-point precision comparisons on the Main Thread.
     */
    private suspend fun deduplicateAndEmit() {
        withContext(Dispatchers.Default) {
            val unique = allExtractedPoints.distinctBy { point ->
                Pair(point.roundedX, point.roundedY)
            }
            _uiState.value = UiState.Success(unique)
        }
    }

    /**
     * Applet list manipulation - Add Coordinate
     */
    fun addPoint(point: UtmPoint) {
        viewModelScope.launch(Dispatchers.Default) {
            allExtractedPoints.add(point)
            deduplicateAndEmit()
        }
    }

    /**
     * Applet list manipulation - Edit Coordinate
     */
    fun editPoint(index: Int, updatedPoint: UtmPoint) {
        viewModelScope.launch(Dispatchers.Default) {
            val currentList = (uiState.value as? UiState.Success)?.points?.toMutableList() ?: return@launch
            if (index in currentList.indices) {
                // Find actual point in global list and update
                val oldPoint = currentList[index]
                val globalIdx = allExtractedPoints.indexOfFirst { it.roundedX == oldPoint.roundedX && it.roundedY == oldPoint.roundedY }
                if (globalIdx != -1) {
                    allExtractedPoints[globalIdx] = updatedPoint
                } else {
                    allExtractedPoints.add(updatedPoint)
                }
                deduplicateAndEmit()
            }
        }
    }

    /**
     * Applet list manipulation - Delete Coordinate
     */
    fun deletePoint(index: Int) {
        viewModelScope.launch(Dispatchers.Default) {
            val currentList = (uiState.value as? UiState.Success)?.points ?: return@launch
            if (index in currentList.indices) {
                val target = currentList[index]
                allExtractedPoints.removeAll { it.roundedX == target.roundedX && it.roundedY == target.roundedY }
                deduplicateAndEmit()
            }
        }
    }

    /**
     * Export KML file directly to a secure SAF-returned Document Uri.
     */
    fun exportKmlToUri(context: Context, docUri: Uri) {
        val currentPoints = (uiState.value as? UiState.Success)?.points ?: return
        if (currentPoints.isEmpty()) return

        viewModelScope.launch(Dispatchers.IO) {
            try {
                // Convert coordinates from UTM to Lat/Lon
                val latLonPoints = currentPoints.map { p ->
                    CoordinateUtils.convertUtmZone41NToLatLon(p.x, p.y)
                }

                // Generate KML string
                val kmlString = CoordinateUtils.generateKmlString(latLonPoints)

                // Write file through secure SAF contentResolver stream
                context.contentResolver.openOutputStream(docUri)?.use { outputStream ->
                    BufferedWriter(OutputStreamWriter(outputStream)).use { writer ->
                        writer.write(kmlString)
                    }
                }
                Log.d(TAG, "KML exported successfully to: \$docUri")
            } catch (e: Exception) {
                Log.e(TAG, "Failed exporting KML output", e)
            }
        }
    }
}`
  },
  {
    name: "MainActivity.kt",
    language: "kotlin",
    path: "app/src/main/java/com/survey/utmextractor/MainActivity.kt",
    description: "Material 3 visual implementation featuring horizontal thumbnail scroll views, animated loading overlay, coordinates list, and interactive point dialog editors.",
    content: `package com.survey.utmextractor

import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.survey.utmextractor.ui.MainViewModel
import com.survey.utmextractor.ui.UiState
import com.survey.utmextractor.utils.UtmPoint

class MainActivity : ComponentActivity() {
    private val viewModel: MainViewModel by viewModels()

    @OptIn(ExperimentalMaterial3Api::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(
                colorScheme = lightColorScheme(
                    primary = Color(0xFF3F51B5), // Deep Indigo
                    onPrimary = Color.White,
                    secondary = Color(0xFF009688), // Vibrant Teal
                    onSecondary = Color.White,
                    surfaceVariant = Color(0xFFF0F2F9)
                )
            ) {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    val context = LocalContext.current
                    val uiState by viewModel.uiState.collectAsState()
                    val selectedUris by viewModel.selectedUris.collectAsState()

                    // SAF Launcher for Picking Multiple Images
                    val pickImagesLauncher = rememberLauncherForActivityResult(
                        contract = ActivityResultContracts.PickMultipleVisualMedia()
                    ) { uris ->
                        if (uris.isNotEmpty()) {
                            viewModel.processImages(context, uris)
                        }
                    }

                    // SAF Launcher for Creating KML File
                    val createKmlLauncher = rememberLauncherForActivityResult(
                        contract = ActivityResultContracts.CreateDocument("application/vnd.google-earth.kml+xml")
                    ) { uri ->
                        uri?.let {
                            viewModel.exportKmlToUri(context, it)
                        }
                    }

                    var showEditDialog by remember { mutableStateOf<Pair<Int, UtmPoint>?>(null) }
                    var showAddDialog by remember { mutableStateOf(false) }

                    Scaffold(
                        topBar = {
                            TopAppBar(
                                title = { Text("Android UTM Extractor", fontWeight = FontWeight.Bold) },
                                colors = TopAppBarDefaults.topAppBarColors(
                                    containerColor = MaterialTheme.colorScheme.primary,
                                    titleContentColor = Color.White
                                )
                            )
                        },
                        floatingActionButton = {
                            Column(
                                verticalArrangement = Arrangement.spacedBy(16.dp),
                                horizontalAlignment = Alignment.End
                            ) {
                                // Add Manual Coordinate FAB
                                FloatingActionButton(
                                    onClick = { showAddDialog = true },
                                    containerColor = MaterialTheme.colorScheme.secondary,
                                    contentColor = Color.White
                                ) {
                                    Icon(Icons.Default.Add, contentDescription = "Add Point")
                                }

                                // Export KML FAB
                                val successState = uiState as? UiState.Success
                                if (successState != null && successState.points.isNotEmpty()) {
                                    ExtendedFloatingActionButton(
                                        onClick = { createKmlLauncher.launch("survey_boundary.kml") },
                                        icon = { Icon(Icons.Default.Share, contentDescription = "Export KML") },
                                        text = { Text("Export KML") },
                                        containerColor = MaterialTheme.colorScheme.primary,
                                        contentColor = Color.White
                                    )
                                }
                            }
                        }
                    ) { paddingValues ->
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(paddingValues)
                        ) {
                            Column(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .padding(16.dp)
                            ) {
                                // Horizontal Row of Selected Map Images
                                Text(
                                    text = "Selected Maps: \${selectedUris.size}",
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.SemiBold
                                )

                                Spacer(modifier = Modifier.height(8.dp))

                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Button(
                                        onClick = { pickImagesLauncher.launch(ActivityResultContracts.PickVisualMedia.Request()) },
                                        shape = RoundedCornerShape(8.dp),
                                        colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary)
                                    ) {
                                        Text("Select Images")
                                    }

                                    Spacer(modifier = Modifier.width(12.dp))

                                    LazyRow(
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        modifier = Modifier.weight(1.0f)
                                    ) {
                                        items(selectedUris) { uri ->
                                            AsyncImage(
                                                model = uri,
                                                contentDescription = "Map Thumbnail",
                                                modifier = Modifier
                                                    .size(60.dp)
                                                    .clip(RoundedCornerShape(8.dp))
                                                    .border(1.dp, Color.LightGray, RoundedCornerShape(8.dp)),
                                                contentScale = ContentScale.Crop
                                            )
                                        }
                                    }
                                }

                                Spacer(modifier = Modifier.height(24.dp))

                                Text(
                                    text = "Extracted UTM Coordinates (Zone 41N)",
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.SemiBold
                                )

                                Spacer(modifier = Modifier.height(12.dp))

                                // List of Coordinates
                                when (val state = uiState) {
                                    is UiState.Idle -> {
                                        Box(
                                            modifier = Modifier.fillMaxWidth().weight(1f),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Text(
                                                "No maps processed yet. Tap 'Select Images' to begin OCR extraction.",
                                                style = MaterialTheme.typography.bodyMedium,
                                                color = Color.Gray
                                            )
                                        }
                                    }
                                    is UiState.Processing -> {
                                        // Wait, the processing state will show the loading overlay centered
                                    }
                                    is UiState.Error -> {
                                        Box(
                                            modifier = Modifier.fillMaxWidth().weight(1f),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Text(
                                                state.message,
                                                style = MaterialTheme.typography.bodyMedium,
                                                color = MaterialTheme.colorScheme.error
                                            )
                                        }
                                    }
                                    is UiState.Success -> {
                                        if (state.points.isEmpty()) {
                                            Box(
                                                modifier = Modifier.fillMaxWidth().weight(1f),
                                                contentAlignment = Alignment.Center
                                            ) {
                                                Text(
                                                    "No UTM coordinates found in the selected images. Use manual addition or upload a clearer map.",
                                                    style = MaterialTheme.typography.bodyMedium,
                                                    color = Color.Gray
                                                )
                                            }
                                        } else {
                                            LazyColumn(
                                                modifier = Modifier.weight(1f),
                                                verticalArrangement = Arrangement.spacedBy(8.dp)
                                            ) {
                                                itemsIndexed(state.points) { idx, point ->
                                                    ElevatedCard(
                                                        modifier = Modifier.fillMaxWidth(),
                                                        colors = CardDefaults.elevatedCardColors(
                                                            containerColor = MaterialTheme.colorScheme.surface
                                                        )
                                                    ) {
                                                        Row(
                                                            modifier = Modifier.padding(16.dp).fillMaxWidth(),
                                                            horizontalArrangement = Arrangement.SpaceBetween,
                                                            verticalAlignment = Alignment.CenterVertically
                                                        ) {
                                                            Column {
                                                                Text(
                                                                    text = point.label,
                                                                    style = MaterialTheme.typography.titleSmall,
                                                                    fontWeight = FontWeight.Bold,
                                                                    color = MaterialTheme.colorScheme.primary
                                                                )
                                                                Spacer(modifier = Modifier.height(4.dp))
                                                                Text("X: \${point.roundedX} m", style = MaterialTheme.typography.bodyMedium)
                                                                Text("Y: \${point.roundedY} m", style = MaterialTheme.typography.bodyMedium)
                                                            }

                                                            Row {
                                                                IconButton(onClick = { showEditDialog = Pair(idx, point) }) {
                                                                    Icon(
                                                                        Icons.Default.Edit,
                                                                        contentDescription = "Edit Point",
                                                                        tint = MaterialTheme.colorScheme.primary
                                                                    )
                                                                }
                                                                IconButton(onClick = { viewModel.deletePoint(idx) }) {
                                                                    Icon(
                                                                        Icons.Default.Delete,
                                                                        contentDescription = "Delete Point",
                                                                        tint = Color.Red
                                                                    )
                                                                }
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            // Asynchronous OCR Loading Overlay
                            AnimatedVisibility(
                                visible = uiState is UiState.Processing,
                                enter = fadeIn(),
                                exit = fadeOut()
                            ) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxSize()
                                        .background(Color.Black.copy(alpha = 0.5f)),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Column(
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        modifier = Modifier
                                            .background(Color.White, shape = RoundedCornerShape(12.dp))
                                            .padding(32.dp)
                                    ) {
                                        CircularProgressIndicator(color = MaterialTheme.colorScheme.secondary)
                                        Spacer(modifier = Modifier.height(16.dp))
                                        Text(
                                            text = "Processing images...",
                                            style = MaterialTheme.typography.bodyMedium,
                                            fontWeight = FontWeight.Bold,
                                            color = Color.Black
                                        )
                                    }
                                }
                            }
                        }
                    }

                    // Edit Dialog
                    showEditDialog?.let { (index, point) ->
                        var labelState by remember { mutableStateOf(point.label) }
                        var xState by remember { mutableStateOf(point.x.toString()) }
                        var yState by remember { mutableStateOf(point.y.toString()) }

                        AlertDialog(
                            onDismissRequest = { showEditDialog = null },
                            title = { Text("Edit UTM Coordinate") },
                            text = {
                                Column {
                                    OutlinedTextField(
                                        value = labelState,
                                        onValueChange = { labelState = it },
                                        label = { Text("Label") },
                                        modifier = Modifier.fillMaxWidth()
                                    )
                                    Spacer(modifier = Modifier.height(8.dp))
                                    OutlinedTextField(
                                        value = xState,
                                        onValueChange = { xState = it },
                                        label = { Text("Easting (X)") },
                                        modifier = Modifier.fillMaxWidth()
                                    )
                                    Spacer(modifier = Modifier.height(8.dp))
                                    OutlinedTextField(
                                        value = yState,
                                        onValueChange = { yState = it },
                                        label = { Text("Northing (Y)") },
                                        modifier = Modifier.fillMaxWidth()
                                    )
                                }
                            },
                            confirmButton = {
                                Button(
                                    onClick = {
                                        try {
                                            viewModel.editPoint(
                                                index,
                                                UtmPoint(xState.toDouble(), yState.toDouble(), labelState)
                                            )
                                            showEditDialog = null
                                        } catch (e: NumberFormatException) {
                                            // Handle parsing error in UI safely
                                        }
                                    }
                                ) {
                                    Text("Save")
                                }
                            },
                            dismissButton = {
                                TextButton(onClick = { showEditDialog = null }) {
                                    Text("Cancel")
                                }
                            }
                        )
                    }

                    // Add Manual Dialog
                    if (showAddDialog) {
                        var labelState by remember { mutableStateOf("PT-\${(uiState as? UiState.Success)?.points?.size?.plus(1) ?: 1}") }
                        var xState by remember { mutableStateOf("") }
                        var yState by remember { mutableStateOf("") }

                        AlertDialog(
                            onDismissRequest = { showAddDialog = false },
                            title = { Text("Add UTM Coordinate") },
                            text = {
                                Column {
                                    OutlinedTextField(
                                        value = labelState,
                                        onValueChange = { labelState = it },
                                        label = { Text("Label") },
                                        modifier = Modifier.fillMaxWidth()
                                    )
                                    Spacer(modifier = Modifier.height(8.dp))
                                    OutlinedTextField(
                                        value = xState,
                                        onValueChange = { xState = it },
                                        label = { Text("Easting (X) - 6 digits") },
                                        modifier = Modifier.fillMaxWidth()
                                    )
                                    Spacer(modifier = Modifier.height(8.dp))
                                    OutlinedTextField(
                                        value = yState,
                                        onValueChange = { yState = it },
                                        label = { Text("Northing (Y) - 7 digits") },
                                        modifier = Modifier.fillMaxWidth()
                                    )
                                }
                            },
                            confirmButton = {
                                Button(
                                    onClick = {
                                        try {
                                            viewModel.addPoint(
                                                UtmPoint(xState.toDouble(), yState.toDouble(), labelState)
                                            )
                                            showAddDialog = false
                                        } catch (e: NumberFormatException) {
                                            // Fail silently / stay in dialog safely
                                        }
                                    }
                                ) {
                                    Text("Add")
                                }
                            },
                            dismissButton = {
                                TextButton(onClick = { showAddDialog = false }) {
                                    Text("Cancel")
                                }
                            }
                        )
                    }
                }
            }
        }
    }
}`
  }
];
