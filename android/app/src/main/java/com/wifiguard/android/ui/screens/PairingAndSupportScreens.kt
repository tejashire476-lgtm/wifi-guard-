package com.wifiguard.android.ui.screens

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.projection.MediaProjectionManager
import android.view.ViewGroup
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.LinkOff
import androidx.compose.material.icons.filled.PhoneOff
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.ScreenShare
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.common.InputImage
import com.wifiguard.android.domain.models.AppScreenRoute
import com.wifiguard.android.ui.WiFiGuardUiState
import com.wifiguard.android.ui.components.BadgeTone
import com.wifiguard.android.ui.components.ErrorBanner
import com.wifiguard.android.ui.components.MetricRow
import com.wifiguard.android.ui.components.StatusBadge
import com.wifiguard.android.ui.components.WiFiGuardCard
import com.wifiguard.android.ui.theme.CharcoalCard
import com.wifiguard.android.ui.theme.DangerRed
import com.wifiguard.android.ui.theme.ElectricBlue
import com.wifiguard.android.ui.theme.NeonGreen
import com.wifiguard.android.ui.theme.TextSecondary
import java.util.concurrent.Executors

@Composable
fun QrScannerScreen(
    uiState: WiFiGuardUiState,
    onQrScanned: (String) -> Unit,
    onDismissError: () -> Unit
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var hasCameraPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED
        )
    }
    var showCameraRationale by remember { mutableStateOf(false) }
    var manualPayload by remember { mutableStateOf("") }
    var scannedOnce by remember { mutableStateOf(false) }

    val cameraPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        hasCameraPermission = granted
    }

    if (showCameraRationale) {
        AlertDialog(
            onDismissRequest = { showCameraRationale = false },
            containerColor = CharcoalCard,
            title = { Text("Camera Permission for QR Pairing") },
            text = {
                Text(
                    "Camera access is used ONLY while this QR Scanner screen is open to read a single-use pairing QR code. WiFi Guard never uses the camera in the background."
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        showCameraRationale = false
                        cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = NeonGreen)
                ) {
                    Text("Allow Camera")
                }
            },
            dismissButton = {
                TextButton(onClick = { showCameraRationale = false }) { Text("Cancel") }
            }
        )
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        if (!uiState.errorMessage.isNullOrBlank()) {
            ErrorBanner(message = uiState.errorMessage, onDismiss = onDismissError)
        }

        WiFiGuardCard {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Default.QrCodeScanner, contentDescription = null, tint = NeonGreen)
                Spacer(modifier = Modifier.width(8.dp))
                Text("Scan Pairing QR Code", style = MaterialTheme.typography.titleLarge)
            }
            Text(
                "Point the camera at the QR code generated on the WiFi Guard web dashboard.",
                style = MaterialTheme.typography.bodySmall,
                color = TextSecondary
            )

            if (hasCameraPermission) {
                val cameraExecutor = remember { Executors.newSingleThreadExecutor() }
                DisposableEffect(Unit) {
                    onDispose { cameraExecutor.shutdown() }
                }

                AndroidView(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(260.dp),
                    factory = { ctx ->
                        val previewView = PreviewView(ctx).apply {
                            layoutParams = ViewGroup.LayoutParams(
                                ViewGroup.LayoutParams.MATCH_PARENT,
                                ViewGroup.LayoutParams.MATCH_PARENT
                            )
                        }
                        val cameraProviderFuture = ProcessCameraProvider.getInstance(ctx)
                        cameraProviderFuture.addListener({
                            val cameraProvider = cameraProviderFuture.get()
                            val preview = Preview.Builder().build().also {
                                it.setSurfaceProvider(previewView.surfaceProvider)
                            }
                            val scanner = BarcodeScanning.getClient()
                            val analysis = ImageAnalysis.Builder()
                                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                                .build()
                            analysis.setAnalyzer(cameraExecutor) { imageProxy ->
                                @androidx.camera.core.ExperimentalGetImage
                                val mediaImage = imageProxy.image
                                if (mediaImage != null && !scannedOnce) {
                                    val input = InputImage.fromMediaImage(
                                        mediaImage,
                                        imageProxy.imageInfo.rotationDegrees
                                    )
                                    scanner.process(input)
                                        .addOnSuccessListener { barcodes ->
                                            val rawValue = barcodes.firstOrNull()?.rawValue
                                            if (!rawValue.isNullOrBlank() && !scannedOnce) {
                                                scannedOnce = true
                                                onQrScanned(rawValue)
                                            }
                                        }
                                        .addOnCompleteListener { imageProxy.close() }
                                } else {
                                    imageProxy.close()
                                }
                            }

                            runCatching {
                                cameraProvider.unbindAll()
                                cameraProvider.bindToLifecycle(
                                    lifecycleOwner,
                                    CameraSelector.DEFAULT_BACK_CAMERA,
                                    preview,
                                    analysis
                                )
                            }
                        }, ContextCompat.getMainExecutor(ctx))
                        previewView
                    }
                )
            } else {
                Button(
                    onClick = { showCameraRationale = true },
                    colors = ButtonDefaults.buttonColors(containerColor = NeonGreen),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Default.CameraAlt, contentDescription = null)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Enable Camera for QR Scan")
                }
            }
        }

        WiFiGuardCard {
            Text("Emulator / Manual QR Payload Entry", style = MaterialTheme.typography.titleMedium)
            OutlinedTextField(
                value = manualPayload,
                onValueChange = { manualPayload = it },
                label = { Text("Paste QR JSON Payload") },
                minLines = 2,
                modifier = Modifier.fillMaxWidth()
            )
            OutlinedButton(
                onClick = { onQrScanned(manualPayload) },
                enabled = manualPayload.isNotBlank(),
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Verify Pairing QR Payload")
            }
        }
    }
}

@Composable
fun PairingConfirmScreen(
    uiState: WiFiGuardUiState,
    onApprovePairing: () -> Unit,
    onRejectPairing: () -> Unit,
    onDismissError: () -> Unit
) {
    val pending = uiState.pendingPairingSession
    val scanned = uiState.scannedQrPayload

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        if (!uiState.errorMessage.isNullOrBlank()) {
            ErrorBanner(message = uiState.errorMessage, onDismiss = onDismissError)
        }

        WiFiGuardCard(accentBorder = NeonGreen) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Confirm Device Pairing", style = MaterialTheme.typography.titleLarge)
                StatusBadge(pending?.status ?: "PENDING", BadgeTone.WARNING)
            }
            MetricRow(
                "Requesting Account",
                pending?.requestedByEmail ?: uiState.userProfile?.email ?: "Verified Owner"
            )
            MetricRow(
                "Session ID",
                pending?.id ?: scanned?.sessionId ?: "Unavailable"
            )
            MetricRow(
                "Expires At",
                pending?.expiresAt ?: scanned?.expiresAt ?: "Unavailable"
            )
            MetricRow(
                "Target Device",
                uiState.snapshot?.let { "${it.hardware.manufacturer} ${it.hardware.model}" } ?: "This Device"
            )
            MetricRow(
                "Registration ID",
                uiState.preferences?.registrationId ?: "Pending Registration"
            )

            Text(
                "Approving binds ONLY this registered Android device to your authenticated WiFi Guard account. Screen sharing will still require separate explicit per-session approval and the Android OS MediaProjection dialog.",
                style = MaterialTheme.typography.bodySmall,
                color = ElectricBlue
            )

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                Button(
                    onClick = onApprovePairing,
                    enabled = !uiState.isLoading && scanned != null,
                    colors = ButtonDefaults.buttonColors(containerColor = NeonGreen),
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(Icons.Default.CheckCircle, contentDescription = null)
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Approve")
                }
                OutlinedButton(
                    onClick = onRejectPairing,
                    enabled = !uiState.isLoading && scanned != null,
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(Icons.Default.Close, contentDescription = null, tint = DangerRed)
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Reject", color = DangerRed)
                }
            }
        }
    }
}

@Composable
fun PairedDevicesScreen(
    uiState: WiFiGuardUiState,
    onNavigate: (AppScreenRoute) -> Unit,
    onRefresh: () -> Unit,
    onRevokePairing: (String) -> Unit,
    onOpenSupportSession: (String) -> Unit,
    onDismissError: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        if (!uiState.errorMessage.isNullOrBlank()) {
            ErrorBanner(message = uiState.errorMessage, onDismiss = onDismissError)
        }

        WiFiGuardCard {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Pairing & Remote Support", style = MaterialTheme.typography.titleLarge)
                OutlinedButton(onClick = onRefresh) { Text("Refresh") }
            }
            Button(
                onClick = { onNavigate(AppScreenRoute.QrScanner) },
                colors = ButtonDefaults.buttonColors(containerColor = NeonGreen),
                modifier = Modifier.fillMaxWidth()
            ) {
                Icon(Icons.Default.QrCodeScanner, contentDescription = null)
                Spacer(modifier = Modifier.width(8.dp))
                Text("Scan Pairing QR Code")
            }
        }

        val pendingSupport = uiState.supportSessions.filter {
            it.status == "REQUESTED" || it.status == "APPROVED" || it.status == "ACTIVE"
        }
        if (pendingSupport.isNotEmpty()) {
            WiFiGuardCard(accentBorder = ElectricBlue) {
                Text("Incoming / Active Support Sessions", style = MaterialTheme.typography.titleMedium)
                pendingSupport.forEach { sess ->
                    MetricRow("Device", sess.deviceLabel)
                    MetricRow("Status", sess.status)
                    Button(
                        onClick = { onOpenSupportSession(sess.id) },
                        colors = ButtonDefaults.buttonColors(containerColor = ElectricBlue),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Icon(Icons.Default.ScreenShare, contentDescription = null)
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Review & Manage Session")
                    }
                }
            }
        }

        WiFiGuardCard {
            Text("Paired Devices (${uiState.pairedDevices.size})", style = MaterialTheme.typography.titleMedium)
            if (uiState.pairedDevices.isEmpty()) {
                Text(
                    "No paired devices found yet. Scan a dashboard QR code to pair this device.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextSecondary
                )
            } else {
                uiState.pairedDevices.forEach { pd ->
                    WiFiGuardCard {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(pd.deviceLabel, style = MaterialTheme.typography.titleMedium)
                            StatusBadge(
                                label = pd.pairingStatus.uppercase(),
                                tone = if (pd.pairingStatus == "active") BadgeTone.SUCCESS else BadgeTone.ERROR
                            )
                        }
                        MetricRow("Registration ID", pd.registrationId)
                        MetricRow("Paired At", pd.pairedAt)
                        if (pd.pairingStatus == "active") {
                            OutlinedButton(
                                onClick = { onRevokePairing(pd.pairingSessionId) },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Icon(Icons.Default.LinkOff, contentDescription = null, tint = DangerRed)
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Revoke Pairing", color = DangerRed)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ActiveSupportSessionScreen(
    uiState: WiFiGuardUiState,
    onApproveWithMediaProjection: (String, Intent) -> Unit,
    onRejectSupport: (String) -> Unit,
    onStopAndEndSupport: (String) -> Unit,
    onRevokePairing: (String) -> Unit,
    onDismissError: () -> Unit
) {
    val context = LocalContext.current
    val active = uiState.activeSupportSession

    val mediaProjectionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val sessId = active?.id ?: return@rememberLauncherForActivityResult
        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            onApproveWithMediaProjection(sessId, result.data!!)
        } else {
            onRejectSupport(sessId)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        if (!uiState.errorMessage.isNullOrBlank()) {
            ErrorBanner(message = uiState.errorMessage, onDismiss = onDismissError)
        }

        if (uiState.isScreenSharingActive) {
            WiFiGuardCard(accentBorder = NeonGreen) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("SCREEN SHARING ACTIVE", style = MaterialTheme.typography.titleMedium, color = NeonGreen)
                    StatusBadge("LIVE", BadgeTone.SUCCESS)
                }
                Text(
                    "Visible indicator: Your Android screen is actively shared over encrypted WebRTC. Microphone and camera capture remain disabled.",
                    style = MaterialTheme.typography.bodySmall
                )
            }
        }

        if (active == null) {
            WiFiGuardCard {
                Text("No Remote Support Request Selected", style = MaterialTheme.typography.titleMedium)
                Text(
                    "When an authenticated WiFi Guard dashboard session requests screen sharing, it appears here for your explicit confirmation.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextSecondary
                )
            }
        } else {
            WiFiGuardCard(accentBorder = if (active.status == "ACTIVE") NeonGreen else ElectricBlue) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("Support Session", style = MaterialTheme.typography.titleLarge)
                    StatusBadge(
                        label = active.status,
                        tone = when (active.status) {
                            "ACTIVE" -> BadgeTone.SUCCESS
                            "REQUESTED", "APPROVED" -> BadgeTone.INFO
                            else -> BadgeTone.ERROR
                        }
                    )
                }
                MetricRow("Device", active.deviceLabel)
                MetricRow("WebRTC State", uiState.webRtcConnectionState)
                MetricRow("Scope", "Screen Share Only (No Mic/Camera)")
                MetricRow("Credential Expires", active.credentialExpiresAt)

                if (active.status == "REQUESTED" || (active.status == "APPROVED" && !uiState.isScreenSharingActive)) {
                    Button(
                        onClick = {
                            val mgr = context.getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
                            mediaProjectionLauncher.launch(mgr.createScreenCaptureIntent())
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = NeonGreen),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Icon(Icons.Default.ScreenShare, contentDescription = null)
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Approve & Start Screen Sharing")
                    }

                    OutlinedButton(
                        onClick = { onRejectSupport(active.id) },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("Reject Request", color = DangerRed)
                    }
                }

                if (active.status == "ACTIVE" || uiState.isScreenSharingActive) {
                    Button(
                        onClick = { onStopAndEndSupport(active.id) },
                        colors = ButtonDefaults.buttonColors(containerColor = DangerRed),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Icon(Icons.Default.PhoneOff, contentDescription = null)
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Stop Sharing & Disconnect")
                    }
                }

                OutlinedButton(
                    onClick = { onRevokePairing(active.pairingSessionId) },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Default.LinkOff, contentDescription = null, tint = DangerRed)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Revoke Device Pairing", color = DangerRed)
                }
            }
        }
    }
}
