import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

val localProps = Properties().apply {
    val file = rootProject.file("local.properties")
    if (file.exists()) {
        file.inputStream().use { load(it) }
    }
}

fun resolveConfig(key: String, defaultValue: String = ""): String {
    val fromLocal = localProps.getProperty(key)?.trim()
    if (!fromLocal.isNullOrEmpty()) return fromLocal
    val fromGradle = project.findProperty(key)?.toString()?.trim()
    if (!fromGradle.isNullOrEmpty()) return fromGradle
    return defaultValue
}

android {
    namespace = "com.wifiguard.android"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.wifiguard.android"
        minSdk = 26
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        vectorDrawables.useSupportLibrary = true

        buildConfigField(
            "String",
            "DEFAULT_SUPABASE_URL",
            "\"${resolveConfig("WIFI_GUARD_SUPABASE_URL", "https://nmgkxsqbnguxxujsfbaz.supabase.co")}\""
        )
        buildConfigField(
            "String",
            "DEFAULT_SUPABASE_PUBLISHABLE_KEY",
            "\"${resolveConfig("WIFI_GUARD_SUPABASE_PUBLISHABLE_KEY", "")}\""
        )
        buildConfigField(
            "String",
            "DEFAULT_API_BASE_URL",
            "\"${resolveConfig("WIFI_GUARD_API_BASE_URL", "https://api.wifiguard.example.com")}\""
        )
    }

    val keystorePropsFile = rootProject.file("keystore.properties")
    val keystoreProps = Properties().apply {
        if (keystorePropsFile.exists()) {
            keystorePropsFile.inputStream().use { load(it) }
        }
    }

    signingConfigs {
        if (keystorePropsFile.exists()) {
            create("release") {
                val relStorePath = keystoreProps.getProperty("storeFile")?.trim().orEmpty()
                if (relStorePath.isNotEmpty()) {
                    storeFile = rootProject.file(relStorePath)
                }
                storePassword = keystoreProps.getProperty("storePassword")?.trim()
                keyAlias = keystoreProps.getProperty("keyAlias")?.trim()
                keyPassword = keystoreProps.getProperty("keyPassword")?.trim()
            }
        }
    }

    buildTypes {
        release {
            isDebuggable = false
            isMinifyEnabled = true
            isShrinkResources = true
            if (keystorePropsFile.exists()) {
                signingConfig = signingConfigs.getByName("release")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            buildConfigField("boolean", "ALLOW_DEBUG_HTTP", "false")
        }
        debug {
            isMinifyEnabled = false
            buildConfigField("boolean", "ALLOW_DEBUG_HTTP", "false")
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
        buildConfig = true
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2024.06.00")
    implementation(composeBom)
    androidTestImplementation(composeBom)

    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.3")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.3")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.3")
    implementation("androidx.activity:activity-compose:1.9.0")

    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.navigation:navigation-compose:2.7.7")

    // DataStore (non-secret preferences only)
    implementation("androidx.datastore:datastore-preferences:1.1.1")

    // WorkManager + Coroutines
    implementation("androidx.work:work-runtime-ktx:2.9.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")

    // Networking: Retrofit + OkHttp + Gson + Authenticated Socket.IO
    implementation("com.squareup.retrofit2:retrofit:2.11.0")
    implementation("com.squareup.retrofit2:converter-gson:2.11.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("io.socket:socket.io-client:2.1.0")

    // WebRTC (Screen Sharing via official MediaProjection API)
    implementation("io.github.webrtc-sdk:android:125.6422.06")

    // QR Code Scanner (CameraX + ML Kit)
    implementation("androidx.camera:camera-camera2:1.3.4")
    implementation("androidx.camera:camera-lifecycle:1.3.4")
    implementation("androidx.camera:camera-view:1.3.4")
    implementation("com.google.mlkit:barcode-scanning:17.2.0")

    // Unit Testing
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.8.1")
    testImplementation("com.squareup.okhttp3:mockwebserver:4.12.0")

    // Instrumented UI Testing
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.6.1")
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
    debugImplementation("androidx.compose.ui:ui-tooling")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}
