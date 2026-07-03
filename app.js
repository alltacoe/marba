// ==============================================================================
// 🏷️ Site Branding — แก้ชื่อเว็บและ logo ที่จุดเดียว
// ==============================================================================
const SITE_BRANDING = {
    pageTitle: "สำนักงานสาธารณสุขจังหวัดนครราชสีมา - ระบบแผนที่โรคระบาด",
    description:
        "ระบบแผนที่ดาวเทียมเชิงโต้ตอบ สำหรับติดตามโรคระบาด ปักหมุด กำหนดรัศมี และตรวจสอบเขตปกครองท้องถิ่นไทย - สำนักงานสาธารณสุขจังหวัดนครราชสีมา",
    shortName: "สสจ.นครราชสีมา",
    subtitle: "ระบบแผนที่โรคระบาด",
    logoSrc: "logo.png",
    logoVersion: 2,
};

function applySiteBranding() {
    const logoUrl = `${SITE_BRANDING.logoSrc}?v=${SITE_BRANDING.logoVersion}`;

    document.title = SITE_BRANDING.pageTitle;

    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.content = SITE_BRANDING.description;

    document.querySelectorAll(".logo-img, .logo-img-mobile").forEach((img) => {
        img.src = logoUrl;
        img.alt = `${SITE_BRANDING.shortName} logo`;
    });

    const favicon = document.querySelector('link[rel="icon"]');
    if (favicon) favicon.href = logoUrl;

    document.querySelectorAll(".logo-title").forEach((el) => {
        el.textContent = SITE_BRANDING.shortName;
    });

    const mobileName = document.querySelector(".mobile-logo span");
    if (mobileName) mobileName.textContent = SITE_BRANDING.shortName;

    document.querySelectorAll(".logo-subtitle").forEach((el) => {
        el.textContent = SITE_BRANDING.subtitle;
    });
}

// ==============================================================================
// 🗺️ Application State and Initializer
// ==============================================================================
let map;
let pins = [];
const KORAT_CENTER = [14.9707, 102.1018];
const defaultLocation = KORAT_CENTER;
const pinsLocalStorageKey = "antigravity_interactive_map_pins";
const themeLocalStorageKey = "antigravity_map_theme";
let subdistrictsGeoJSON = null;
let subdistrictLayer = null;
let hospitalLayer = null;
let hospitalsGeoJSONFeatures = [];
let hospitalsData = [];
let hospitalsLoaded = false;
let layerControl = null;

const HOSPITALS_GEOJSON_URL = "hospitals_prov30.json";
const HOSPITAL_MIN_ZOOM = 12;
const HOSPITAL_PIN_ZOOM = 12;

const HOSTYPE_LABELS = {
    "01": "สำนักงานสาธารณสุขจังหวัด",
    "02": "สำนักงานสาธารณสุขอำเภอ",
    "05": "โรงพยาบาลศูนย์/โรงพยาบาลทั่วไป",
    "06": "โรงพยาบาลชุมชน",
    "07": "โรงพยาบาลชุมชน",
    "08": "ศูนย์สุขภาพชุมชน",
    "13": "ศูนย์แพทย์ชุมชนเมือง",
    "18": "โรงพยาบาลส่งเสริมสุขภาพตำบล",
};

// ==============================================================================
// 🏥 Report Type Config
// ==============================================================================
const REPORT_TYPES = {
    general:    { label: "ทั่วไป",        icon: "fa-circle-info",    color: "#3b82f6", emoji: "ℹ️" },
    dengue:     { label: "ไข้เลือดออก",   icon: "fa-droplet",        color: "#ef4444", emoji: "🩸" },
    meningitis: { label: "ไข้หูดับ",      icon: "fa-head-side-virus", color: "#f97316", emoji: "🧠" },
    rabies:     { label: "สุนัขบ้า",      icon: "fa-paw",            color: "#a855f7", emoji: "🐾" },
    cluster:    { label: "คลัสเตอร์",     icon: "fa-circle-nodes",   color: "#eab308", emoji: "🔶" }
};

function getSelectedReportType() {
    const active = document.querySelector(".report-type-chip.active");
    return active ? active.dataset.type : "general";
}

function setupReportTypeChips() {
    const chips = document.querySelectorAll(".report-type-chip");
    chips.forEach(chip => {
        const chipColor = chip.dataset.color;
        chip.style.setProperty("--chip-color", chipColor);
        chip.addEventListener("click", () => {
            chips.forEach(c => c.classList.remove("active"));
            chip.classList.add("active");
            // Auto-set circle color to match report type
            const colorInput = document.getElementById("pin-color");
            if (colorInput) colorInput.value = chipColor;
        });
    });
    // Init first chip color var
    chips.forEach(c => c.style.setProperty("--chip-color", c.dataset.color));
}

// ==============================================================================
// 🔽 Report Type Filter (Checkbox-based show/hide)
// ==============================================================================
function setupReportFilter() {
    const allCheckbox = reportFilterList.querySelector('[data-type="all"]');

    reportFilterCheckboxes.forEach(checkbox => {
        // Click on the label wrapper to trigger checkbox (since checkbox is display:none)
        const label = checkbox.closest(".report-filter-item");
        if (label) {
            label.addEventListener("click", (e) => {
                // Prevent native label->checkbox toggle (doesn't work with display:none anyway)
                e.preventDefault();
                e.stopPropagation();
                checkbox.checked = !checkbox.checked;
                checkbox.dispatchEvent(new Event("change", { bubbles: true }));
            });
        }

        checkbox.addEventListener("change", (e) => {
            const type = checkbox.dataset.type;

            // "All" checkbox logic: sync with individual checkboxes
            if (type === "all") {
                const isChecked = checkbox.checked;
                reportFilterCheckboxes.forEach(cb => {
                    if (cb.dataset.type !== "all") {
                        cb.checked = isChecked;
                    }
                });
            } else {
                // Update "All" checkbox state based on individual checkboxes
                const individualCheckboxes = Array.from(reportFilterCheckboxes).filter(
                    cb => cb.dataset.type !== "all"
                );
                const allChecked = individualCheckboxes.every(cb => cb.checked);
                if (allCheckbox) {
                    allCheckbox.checked = allChecked;
                }
            }

            applyReportFilter();
        });
    });
}

function applyReportFilter() {
    const allCheckbox = reportFilterList.querySelector('[data-type="all"]');
    const allChecked = allCheckbox && allCheckbox.checked;

    if (allChecked) {
        // Show all pins — restore layers to map if removed
        pins.forEach(pin => {
            if (pin.marker && !map.hasLayer(pin.marker)) {
                map.addLayer(pin.marker);
            }
            if (pin.circle && !map.hasLayer(pin.circle)) {
                map.addLayer(pin.circle);
            }
        });
        return;
    }

    // Build list of visible types
    const visibleTypes = new Set();
    reportFilterCheckboxes.forEach(cb => {
        if (cb.dataset.type !== "all" && cb.checked) {
            visibleTypes.add(cb.dataset.type);
        }
    });

    pins.forEach(pin => {
        const pinType = pin.reportType || "general";
        const isVisible = visibleTypes.has(pinType);

        if (pin.marker) {
            if (isVisible) {
                map.hasLayer(pin.marker) || map.addLayer(pin.marker);
                pin.circle && (map.hasLayer(pin.circle) || map.addLayer(pin.circle));
            } else {
                map.hasLayer(pin.marker) && map.removeLayer(pin.marker);
                pin.circle && map.hasLayer(pin.circle) && map.removeLayer(pin.circle);
            }
        }
    });
}


// Basemaps definition
const basemaps = {
    googleHybrid: L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
        maxZoom: 20,
        attribution: '&copy; Google Satellite Hybrid'
    }),
    googleSatellite: L.tileLayer('https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', {
        maxZoom: 20,
        attribution: '&copy; Google Satellite'
    }),
    esriSatellite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        attribution: 'Tiles &copy; Esri &mdash; Source: Esri'
    }),
    osm: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    })
};

// ==============================================================================
// 🛠️ Dom Elements References
// ==============================================================================
const searchInput = document.getElementById("search-input");
const searchBtn = document.getElementById("search-btn");
const searchResultsPanel = document.getElementById("search-results");
const pinLabelInput = document.getElementById("pin-label");
const pinLatInput = document.getElementById("pin-lat");
const pinLngInput = document.getElementById("pin-lng");
const pinRadiusInput = document.getElementById("pin-radius");
const pinColorInput = document.getElementById("pin-color");
const addPinBtn = document.getElementById("add-pin-btn");
const pinsList = document.getElementById("pins-list");
const pinsCountEl = document.getElementById("pins-count");
const clearAllBtn = document.getElementById("clear-all-btn");
const exportBtn = document.getElementById("export-btn");
const importFileInput = document.getElementById("import-file");
const themeToggleBtn = document.getElementById("theme-toggle");
const themeToggleMobileBtn = document.getElementById("theme-toggle-mobile");
const sidebarEl = document.getElementById("sidebar");
const sidebarOverlay = document.getElementById("sidebar-overlay");
const mobileMenuBtn = document.getElementById("mobile-menu-btn");
const menuIcon = document.getElementById("menu-icon");
const sidebarCloseBtn = document.getElementById("sidebar-close-btn");
const fabAddPin = document.getElementById("fab-add-pin");
const gpsAutofillBtn = document.getElementById("gps-autofill-btn");
const fabGps = document.getElementById("fab-gps");
const reportFilterList = document.getElementById("report-filter-list");
const reportFilterCheckboxes = document.querySelectorAll(".report-filter-checkbox");

// ==============================================================================
// 🚀 Page Setup and Lifecycle
// ==============================================================================
document.addEventListener("DOMContentLoaded", async () => {
    applySiteBranding();
    initTheme();
    initMap();
    await loadPins();
    setupEventListeners();
    setupMobileMenu();
    setupReportTypeChips();
    setupReportFilter();
    loadSubdistrictsGIS();
    loadHospitals();
});

// Theme setup (Light / Dark Mode)
function initTheme() {
    const savedTheme = localStorage.getItem(themeLocalStorageKey) || "dark";
    document.documentElement.setAttribute("data-theme", savedTheme);
    updateThemeToggleIcon(savedTheme);
}

function updateThemeToggleIcon(theme) {
    // Desktop toggle
    const icon = themeToggleBtn.querySelector("i");
    if (theme === "dark") {
        icon.className = "fa-solid fa-sun";
        themeToggleBtn.title = "สลับเป็นโหมดสว่าง";
    } else {
        icon.className = "fa-solid fa-moon";
        themeToggleBtn.title = "สลับเป็นโหมดมืด";
    }
    // Mobile toggle sync
    if (themeToggleMobileBtn) {
        const mIcon = themeToggleMobileBtn.querySelector("i");
        if (theme === "dark") {
            mIcon.className = "fa-solid fa-sun";
            themeToggleMobileBtn.title = "สลับเป็นโหมดสว่าง";
        } else {
            mIcon.className = "fa-solid fa-moon";
            themeToggleMobileBtn.title = "สลับเป็นโหมดมืด";
        }
    }
}

function toggleTheme() {
    const currentTheme = document.documentElement.getAttribute("data-theme");
    const newTheme = currentTheme === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", newTheme);
    localStorage.setItem(themeLocalStorageKey, newTheme);
    updateThemeToggleIcon(newTheme);
}

themeToggleBtn.addEventListener("click", toggleTheme);
if (themeToggleMobileBtn) {
    themeToggleMobileBtn.addEventListener("click", toggleTheme);
}

// ==============================================================================
// 📱 Mobile Menu (Sidebar Drawer)
// ==============================================================================
function setupMobileMenu() {
    if (!mobileMenuBtn || !sidebarEl) return;

    function openSidebar() {
        sidebarEl.classList.add("open");
        sidebarOverlay.classList.add("active");
        sidebarOverlay.style.display = "block";
        menuIcon.className = "fa-solid fa-xmark";
        // Delay to allow display:block to register before opacity transition
        requestAnimationFrame(() => {
            sidebarOverlay.style.opacity = "1";
        });
    }

    function closeSidebar() {
        sidebarEl.classList.remove("open");
        sidebarOverlay.classList.remove("active");
        sidebarOverlay.style.opacity = "0";
        menuIcon.className = "fa-solid fa-bars";
        setTimeout(() => {
            if (!sidebarOverlay.classList.contains("active")) {
                sidebarOverlay.style.display = "none";
            }
        }, 300);
    }

    mobileMenuBtn.addEventListener("click", () => {
        if (sidebarEl.classList.contains("open")) {
            closeSidebar();
        } else {
            openSidebar();
        }
    });

    if (sidebarCloseBtn) {
        sidebarCloseBtn.addEventListener("click", closeSidebar);
    }

    sidebarOverlay.addEventListener("click", closeSidebar);

    // Auto-close sidebar when user picks a pin in mobile (after adding)
    if (fabAddPin) {
        fabAddPin.classList.add("pulse");
        fabAddPin.addEventListener("click", () => {
            if (window.innerWidth <= 768) {
                openSidebar();
                setTimeout(() => {
                    const labelInput = document.getElementById("pin-label");
                    if (labelInput) labelInput.focus();
                }, 350);
            }
        });
    }
}

// Map Setup
function initMap() {
    map = L.map("map", {
        center: defaultLocation,
        zoom: 9,
        layers: [basemaps.googleHybrid], // Default layer: Google Hybrid
        zoomControl: false,
        zoomDelta: 0.05,
        zoomSnap: 0.05,
        wheelPxPerZoomLevel: 300
    });

    // Layer Controls
    const baseMapsConfig = {
        "แผนที่ดาวเทียม Google (แนะนำ)": basemaps.googleHybrid,
        "ดาวเทียม Google (ไม่มีป้าย)": basemaps.googleSatellite,
        "ดาวเทียม Esri": basemaps.esriSatellite,
        "แผนที่เส้นทาง OSM": basemaps.osm
    };
    layerControl = L.control.layers(baseMapsConfig, null, { position: "topright" }).addTo(map);
    L.control.zoom({ position: "topright" }).addTo(map);

    map.createPane("hospitalPane");
    map.getPane("hospitalPane").style.zIndex = 550;

    // Map click handler
    map.on("click", (e) => {
        const lat = parseFloat(e.latlng.lat.toFixed(6));
        const lng = parseFloat(e.latlng.lng.toFixed(6));
        
        pinLatInput.value = lat;
        pinLngInput.value = lng;
        
        addNewPin(lat, lng);
        
        // Auto-close sidebar on mobile so user can see the pin
        if (window.innerWidth <= 768 && sidebarEl && sidebarEl.classList.contains("open")) {
            sidebarEl.classList.remove("open");
            if (sidebarOverlay) {
                sidebarOverlay.classList.remove("active");
                sidebarOverlay.style.opacity = "0";
                setTimeout(() => { sidebarOverlay.style.display = "none"; }, 300);
            }
            if (menuIcon) menuIcon.className = "fa-solid fa-bars";
        }
    });

    map.on("moveend", updateTooltipVisibility);
    map.on("zoomend", updateTooltipVisibility);
}

// ==============================================================================
// 📍 Reverse Geocoding and Parsing (เทศบาล / อบต. / กรุงเทพฯ / GIS Local Fallback)
// ==============================================================================
function loadSubdistrictsGIS() {
    fetch('subdistricts.geojson?v=3')
        .then(resp => {
            if (!resp.ok) throw new Error("Failed to load subdistricts.geojson");
            return resp.json();
        })
        .then(data => {
            subdistrictsGeoJSON = data;
            console.log("Loaded subdistricts.geojson successfully");
            precomputeBboxes(subdistrictsGeoJSON);
            initSubdistrictLayer();
            reResolvePinsAdminInfo();
            rebuildHospitalsData();
        })
        .catch(err => {
            console.error("GIS load error:", err);
        });
}

function getExpectedAmpCode(provcode, distcode) {
    if (!provcode || !distcode) return null;
    return `${String(provcode).padStart(2, "0")}${String(distcode).padStart(2, "0")}`;
}

function isHospitalLocationValid(lat, lng, provcode, distcode) {
    if (!subdistrictsGeoJSON) return true;

    const expectedAmp = getExpectedAmpCode(provcode, distcode);
    if (!expectedAmp) return true;

    const localFeature = findSubdistrictLocally(lat, lng);
    if (!localFeature) return true;

    return localFeature.properties.amp_code === expectedAmp;
}

function filterValidatedHospitalFeatures(features) {
    return features.filter((feature) => {
        const props = feature.properties || {};
        const coords = feature.geometry?.coordinates;
        if (!coords || coords.length < 2) return false;

        const lng = parseFloat(coords[0]);
        const lat = parseFloat(coords[1]);
        if (!Number.isFinite(lng) || !Number.isFinite(lat) || (lng === 0 && lat === 0)) {
            return false;
        }

        return isHospitalLocationValid(lat, lng, props.provcode, props.distcode);
    });
}

function rebuildHospitalsData() {
    if (!hospitalsGeoJSONFeatures.length) return;

    const validatedFeatures = filterValidatedHospitalFeatures(hospitalsGeoJSONFeatures);
    hospitalsData = validatedFeatures.map((feature) => {
        const props = feature.properties || {};
        const coords = feature.geometry.coordinates;
        return {
            lat: parseFloat(coords[1]),
            lng: parseFloat(coords[0]),
            hosname: props.hosname || "ไม่ระบุชื่อ",
            hoscode: props.hoscode || "-",
            typeLabel: HOSTYPE_LABELS[props.hostype] || `ประเภท ${props.hostype || "-"}`,
            provcode: props.provcode,
            distcode: props.distcode,
        };
    });

    if (hospitalLayer) {
        updateHospitalOverlay();
    }

    const dropped = hospitalsGeoJSONFeatures.length - validatedFeatures.length;
    if (dropped > 0) {
        console.warn(`Filtered ${dropped} hospitals with mismatched GIS coordinates`);
    }
}

function getHospitalStyle(hostype) {
    switch (hostype) {
        case "01": // สำนักงานสาธารณสุขจังหวัด (สสจ.)
            return {
                classModifier: "hospital-marker-icon--orange",
                color: "#f97316"
            };
        case "02": // สำนักงานสาธารณสุขอำเภอ (สสอ.)
            return {
                classModifier: "hospital-marker-icon--blue",
                color: "#2563eb"
            };
        case "05": // โรงพยาบาลศูนย์/โรงพยาบาลทั่วไป
        case "06": // โรงพยาบาลชุมชน
        case "07": // โรงพยาบาลชุมชน (ในข้อมูลจริง)
            return {
                classModifier: "hospital-marker-icon--green",
                color: "#16a34a"
            };
        case "18": // โรงพยาบาลส่งเสริมสุขภาพตำบล (รพ.สต.)
        case "13": // ศูนย์แพทย์ชุมชนเมือง
        default:
            return {
                classModifier: "hospital-marker-icon--red",
                color: "#dc2626"
            };
    }
}

function createHospitalPoint(latlng, zoom, hostype) {
    const radius = zoom >= HOSPITAL_PIN_ZOOM ? 6 : 4;
    const style = getHospitalStyle(hostype);
    return L.circleMarker(latlng, {
        pane: "hospitalPane",
        radius,
        fillColor: style.color,
        fillOpacity: 0.9,
        color: "#ffffff",
        weight: 1,
        opacity: 0.95,
    });
}

function createHospitalPinIcon(hostype) {
    const style = getHospitalStyle(hostype);
    return L.divIcon({
        className: "custom-div-icon hospital-div-icon",
        html: `<div class="hospital-marker-icon hospital-marker-icon--pin ${style.classModifier}"><i class="fa-solid fa-hospital"></i></div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
        popupAnchor: [0, -11],
    });
}

function formatHospitalTooltip(props) {
    const typeLabel = HOSTYPE_LABELS[props.hostype] || `ประเภท ${props.hostype || "-"}`;
    const name = (props.hosname || "ไม่ระบุชื่อ").trim();

    return `
        <div class="hospital-tooltip-content">
            <div class="hospital-tooltip-code">รหัส: ${props.hoscode || "-"}</div>
            <div class="hospital-tooltip-name">${name}</div>
            <div class="hospital-tooltip-type">${typeLabel}</div>
        </div>
    `;
}

function bindHospitalFeature(layer, props) {
    layer.bindPopup(formatHospitalPopup(props), { maxWidth: 280 });
    layer.bindTooltip(formatHospitalTooltip(props), {
        direction: "top",
        offset: [0, -8],
        className: "hospital-tooltip",
        sticky: false,
    });

    layer.on("mouseover", function () {
        map.closeTooltip();
        this.openTooltip();
    });

    layer.on("mouseout", function () {
        this.closeTooltip();
    });

    layer.on("click", L.DomEvent.stopPropagation);
}

function initHospitalLayer() {
    if (hospitalLayer) {
        updateHospitalOverlay();
        return;
    }

    hospitalLayer = L.geoJSON(null, {
        coordsToLatLng: (coords) =>
            new L.LatLng(parseFloat(coords[1]), parseFloat(coords[0])),
        pointToLayer: (feature, latlng) => {
            const zoom = map.getZoom();
            const hostype = feature.properties ? feature.properties.hostype : "";
            if (zoom >= HOSPITAL_PIN_ZOOM) {
                return L.marker(latlng, {
                    icon: createHospitalPinIcon(hostype),
                    pane: "hospitalPane",
                });
            }
            return createHospitalPoint(latlng, zoom, hostype);
        },
        onEachFeature: (feature, layer) => {
            bindHospitalFeature(layer, feature.properties || {});
        },
    });

    if (layerControl) {
        layerControl.addOverlay(hospitalLayer, "หน่วยบริการสุขภาพ (จ.นครราชสีมา)");
    }

    hospitalLayer.addTo(map);
    updateHospitalOverlay();

    map.on("moveend", updateHospitalOverlay);
    map.on("zoomend", updateHospitalOverlay);
    map.on("overlayadd", (e) => {
        if (e.name === "หน่วยบริการสุขภาพ (จ.นครราชสีมา)") {
            updateHospitalOverlay();
        }
    });
}

function updateHospitalOverlay() {
    if (!hospitalLayer || !map.hasLayer(hospitalLayer) || !hospitalsGeoJSONFeatures.length) return;

    const zoom = map.getZoom();
    if (zoom < HOSPITAL_MIN_ZOOM) {
        hospitalLayer.clearLayers();
        return;
    }

    const bounds = map.getBounds();
    const validatedFeatures = filterValidatedHospitalFeatures(hospitalsGeoJSONFeatures);
    const filteredFeatures = validatedFeatures.filter((feature) => {
        const coords = feature.geometry?.coordinates;
        if (!coords) return false;
        const lat = parseFloat(coords[1]);
        const lng = parseFloat(coords[0]);
        return bounds.contains([lat, lng]);
    });

    hospitalLayer.clearLayers();
    hospitalLayer.addData({
        type: "FeatureCollection",
        features: filteredFeatures,
    });
}

function formatHospitalPopup(props) {
    const typeLabel = HOSTYPE_LABELS[props.hostype] || `ประเภท ${props.hostype || "-"}`;
    const beds = props.bed && props.bed !== "0" ? `${props.bed} เตียง` : "ไม่ระบุ";
    const level = props.level_service && props.level_service !== "-" ? props.level_service : "ไม่ระบุ";

    return `
        <div class="hospital-popup">
            <div class="popup-title">${props.hosname || "ไม่ระบุชื่อ"}</div>
            <div class="popup-subtitle">รหัส: ${props.hoscode || "-"}</div>
            <div class="popup-detail"><i class="fa-solid fa-hospital"></i> ${typeLabel}</div>
            <div class="popup-detail"><i class="fa-solid fa-bed"></i> ${beds}</div>
            <div class="popup-detail"><i class="fa-solid fa-layer-group"></i> ${level}</div>
            ${props.address ? `<div class="popup-detail"><i class="fa-solid fa-location-dot"></i> ${props.address}</div>` : ""}
        </div>
    `;
}

function loadHospitals() {
    fetch(HOSPITALS_GEOJSON_URL)
        .then((resp) => {
            if (!resp.ok) throw new Error("Failed to load hospitals_prov30.json");
            return resp.json();
        })
        .then((data) => {
            const validFeatures = (data.features || []).filter((feature) => {
                const coords = feature.geometry?.coordinates;
                if (!coords || coords.length < 2) return false;
                const lng = parseFloat(coords[0]);
                const lat = parseFloat(coords[1]);
                return Number.isFinite(lng) && Number.isFinite(lat) && !(lng === 0 && lat === 0);
            });

            hospitalsGeoJSONFeatures = validFeatures;
            hospitalsLoaded = true;
            initHospitalLayer();
            rebuildHospitalsData();
            console.log(`Loaded ${validFeatures.length} hospital points`);
        })
        .catch((err) => {
            hospitalsLoaded = true;
            console.error("Hospital load error:", err);
        });
}

function reResolvePinsAdminInfo() {
    let updatedAny = false;
    pins.forEach(pin => {
        const localFeature = findSubdistrictLocally(pin.lat, pin.lng);
        if (localFeature) {
            const props = localFeature.properties;
            const tambon = props.tam_th;
            const amphoe = props.amp_th;
            const province = props.pro_th;
            const isBkk = province.includes("กรุงเทพ");
            
            const tPrefix = isBkk ? "แขวง" : "ตำบล";
            const aPrefix = isBkk ? "เขต" : "อำเภอ";
            const pPrefix = isBkk ? "" : "จังหวัด";
            
            const formattedTambon = tambon.startsWith(tPrefix) ? tambon : tPrefix + tambon;
            const formattedAmphoe = amphoe.startsWith(aPrefix) ? amphoe : aPrefix + amphoe;
            const formattedProvince = province.startsWith(pPrefix) ? province : pPrefix + province;
            
            let localGov = "";
            const oldGov = pin.adminInfo.localGov;
            if (!oldGov || oldGov.includes("คาดการณ์") || oldGov.includes("ไม่พบ") || oldGov.includes("ล้มเหลว") || oldGov.includes("กำลังโหลด")) {
                if (isBkk) {
                    localGov = "กรุงเทพมหานคร (เขตการปกครองพิเศษ)";
                } else {
                    if (tambon === "ในเมือง" && amphoe.startsWith("เมือง")) {
                        localGov = `เทศบาลนคร${province} หรือ เทศบาลเมือง`;
                    } else {
                        localGov = `องค์การบริหารส่วนตำบล${tambon} หรือ เทศบาลตำบล${tambon}`;
                    }
                }
            } else {
                localGov = oldGov;
            }
            
            if (pin.adminInfo.tambon !== formattedTambon || pin.adminInfo.localGov !== localGov) {
                pin.adminInfo = {
                    localGov: localGov,
                    tambon: formattedTambon,
                    amphoe: formattedAmphoe,
                    province: formattedProvince
                };
                updateMarkerPopup(pin.marker, pin.label, pin.lat, pin.lng, pin.id, pin.adminInfo);
                updatedAny = true;
            }
        }
    });
    
    if (updatedAny) {
        savePins();
        renderPinsList();
    }
}

function precomputeBboxes(geojson) {
    if (!geojson || !geojson.features) return;
    geojson.features.forEach(f => {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        const geom = f.geometry;
        if (!geom) return;
        
        const processRing = (ring) => {
            ring.forEach(pt => {
                const x = pt[0]; // lng
                const y = pt[1]; // lat
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
            });
        };
        
        if (geom.type === 'Polygon') {
            geom.coordinates.forEach(processRing);
        } else if (geom.type === 'MultiPolygon') {
            geom.coordinates.forEach(poly => {
                poly.forEach(processRing);
            });
        }
        
        f.bbox = { minX, maxX, minY, maxY };
    });
}

function getFeatureAreaSqKm(feature) {
    const stored = Number(feature.properties && feature.properties.area_sqkm);
    if (Number.isFinite(stored) && stored > 0) {
        return stored;
    }

    if (!feature.bbox) {
        return Infinity;
    }

    const { minX, maxX, minY, maxY } = feature.bbox;
    const midLat = ((minY + maxY) / 2) * Math.PI / 180;
    const widthKm = (maxX - minX) * 111.32 * Math.cos(midLat);
    const heightKm = (maxY - minY) * 110.574;
    return Math.max(widthKm * heightKm, 0);
}

function isPointInPolygon(point, vs) {
    var x = point[0], y = point[1];
    var inside = false;
    for (var i = 0, j = vs.length - 1; i < vs.length; j = i++) {
        var xi = vs[i][0], yi = vs[i][1];
        var xj = vs[j][0], yj = vs[j][1];
        
        var intersect = ((yi > y) != (yj > y))
            && (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
}

function isPointInFeature(lat, lng, feature) {
    const point = [lng, lat]; // GeoJSON uses [lng, lat]
    const geom = feature.geometry;
    if (!geom) return false;
    
    if (geom.type === 'Polygon') {
        if (geom.coordinates.length === 0) return false;
        if (isPointInPolygon(point, geom.coordinates[0])) {
            for (let i = 1; i < geom.coordinates.length; i++) {
                if (isPointInPolygon(point, geom.coordinates[i])) return false;
            }
            return true;
        }
    } else if (geom.type === 'MultiPolygon') {
        for (let i = 0; i < geom.coordinates.length; i++) {
            const polygonCoords = geom.coordinates[i];
            if (polygonCoords.length > 0 && isPointInPolygon(point, polygonCoords[0])) {
                let insideHole = false;
                for (let j = 1; j < polygonCoords.length; j++) {
                    if (isPointInPolygon(point, polygonCoords[j])) {
                        insideHole = true;
                        break;
                    }
                }
                if (!insideHole) return true;
            }
        }
    }
    return false;
}

function findSubdistrictLocally(lat, lng) {
    if (!subdistrictsGeoJSON) return null;
    const features = subdistrictsGeoJSON.features;
    let bestFeature = null;
    let bestArea = Infinity;

    for (let i = 0; i < features.length; i++) {
        const f = features[i];
        if (f.bbox &&
            lng >= f.bbox.minX && lng <= f.bbox.maxX &&
            lat >= f.bbox.minY && lat <= f.bbox.maxY) {
            if (isPointInFeature(lat, lng, f)) {
                const area = getFeatureAreaSqKm(f);
                if (area < bestArea) {
                    bestArea = area;
                    bestFeature = f;
                }
            }
        }
    }

    return bestFeature;
}

function getMergedAdminInfo(lat, lng, nominatimAddress = null) {
    const localFeature = findSubdistrictLocally(lat, lng);
    let localProps = localFeature ? localFeature.properties : null;
    let nomInfo = parseAdminInfo(nominatimAddress);
    
    if (localProps) {
        const tambon = localProps.tam_th;
        const amphoe = localProps.amp_th;
        const province = localProps.pro_th;
        const isBkk = province.includes("กรุงเทพ");
        
        const tPrefix = isBkk ? "แขวง" : "ตำบล";
        const aPrefix = isBkk ? "เขต" : "อำเภอ";
        const pPrefix = isBkk ? "" : "จังหวัด";
        
        const formattedTambon = tambon.startsWith(tPrefix) ? tambon : tPrefix + tambon;
        const formattedAmphoe = amphoe.startsWith(aPrefix) ? amphoe : aPrefix + amphoe;
        const formattedProvince = province.startsWith(pPrefix) ? province : pPrefix + province;
        
        let localGov = "";
        
        // Trust Nominatim only if it found an explicit local government (not a predicted fallback)
        if (nomInfo.isExplicitLocalGov && nomInfo.localGov) {
            localGov = nomInfo.localGov;
        } else {
            // Predict based on our 100% correct local GIS Tambon
            if (isBkk) {
                localGov = "กรุงเทพมหานคร (เขตการปกครองพิเศษ)";
            } else {
                if (tambon === "ในเมือง" && amphoe.startsWith("เมือง")) {
                    localGov = `เทศบาลนคร${province} หรือ เทศบาลเมือง`;
                } else {
                    localGov = `องค์การบริหารส่วนตำบล${tambon} หรือ เทศบาลตำบล${tambon}`;
                }
            }
        }
        
        return {
            localGov: localGov,
            tambon: formattedTambon,
            amphoe: formattedAmphoe,
            province: formattedProvince
        };
    }
    
    return nomInfo;
}

function fetchAdminInfo(lat, lng) {
    const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&accept-language=th`;
    return fetch(url, {
        headers: {
            "User-Agent": "InteractiveMapApp/1.0"
        }
    })
    .then(resp => {
        if (!resp.ok) throw new Error("Failed to fetch address");
        return resp.json();
    })
    .then(data => {
        return getMergedAdminInfo(lat, lng, data.address);
    })
    .catch(err => {
        console.error("Reverse geocoding error, falling back to local GIS:", err);
        return getMergedAdminInfo(lat, lng, null);
    });
}

function parseAdminInfo(address) {
    if (!address) {
        return {
            localGov: "ไม่พบข้อมูลผู้ดูแล",
            tambon: "ไม่พบข้อมูลตำบล",
            amphoe: "ไม่พบข้อมูลอำเภอ",
            province: "ไม่พบข้อมูลจังหวัด",
            isExplicitLocalGov: false
        };
    }

    let localGov = "";
    let isExplicitLocalGov = false;
    let tambon = "";
    let amphoe = "";
    let province = address.province || address.state || "";

    for (const key in address) {
        const value = address[key];
        if (typeof value === "string") {
            if (value.includes("เทศบาล") || value.includes("องค์การบริหารส่วนตำบล") || value.includes("อบต.")) {
                localGov = value;
                isExplicitLocalGov = true;
                break;
            }
        }
    }

    for (const key in address) {
        const value = address[key];
        if (typeof value === "string" && (value.includes("อำเภอ") || value.includes("เขต"))) {
            amphoe = value;
            break;
        }
    }
    if (!amphoe && address.county) {
        amphoe = address.county;
    }

    for (const key in address) {
        const value = address[key];
        if (typeof value === "string" && (value.includes("ตำบล") || value.includes("แขวง"))) {
            tambon = value;
            break;
        }
    }
    if (!tambon && address.neighbourhood) {
        tambon = "ตำบล" + address.neighbourhood;
    }
    if (!tambon && address.subdistrict) {
        tambon = address.subdistrict.includes("ตำบล") || address.subdistrict.includes("แขวง")
            ? address.subdistrict
            : "ตำบล" + address.subdistrict;
    }
    if (!tambon && address.city && address.city.includes("ตำบล")) {
        tambon = address.city;
    }

    if (province.includes("กรุงเทพ") || address.city === "Bangkok" || address.state === "Bangkok") {
        localGov = "กรุงเทพมหานคร (เขตการปกครองพิเศษ)";
        province = "กรุงเทพมหานคร";
        isExplicitLocalGov = true;
        if (address.suburb && !tambon) {
            tambon = address.suburb.includes("แขวง") ? address.suburb : "แขวง" + address.suburb;
        }
        if (address.city_district && !amphoe) {
            amphoe = address.city_district.includes("เขต") ? address.city_district : "เขต" + address.city_district;
        }
    }

    if (!localGov && tambon && tambon.includes("ตำบล")) {
        const cleanTambon = tambon.replace("ตำบล", "").trim();
        localGov = `องค์การบริหารส่วนตำบล${cleanTambon}`;
    }

    return {
        localGov: localGov || "ไม่พบหน่วยงานดูแลหลักในระบบ",
        tambon: tambon || "ไม่ระบุตำบล/แขวง",
        amphoe: amphoe || "ไม่ระบุอำเภอ/เขต",
        province: province || "ไม่ระบุจังหวัด",
        isExplicitLocalGov: isExplicitLocalGov
    };
}

function getDistance(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
}

function scanBoundariesLocally(centerLat, centerLng, radiusMeters) {
    if (!subdistrictsGeoJSON) {
        return { municipalities: [], tambons: [], amphoes: [] };
    }
    
    const dLat = radiusMeters / 111000;
    const dLon = radiusMeters / (111000 * Math.cos(centerLat * Math.PI / 180));
    
    const circleMinX = centerLng - dLon;
    const circleMaxX = centerLng + dLon;
    const circleMinY = centerLat - dLat;
    const circleMaxY = centerLat + dLat;
    
    const intersectingFeatures = [];
    
    subdistrictsGeoJSON.features.forEach(f => {
        if (!f.bbox) return;
        
        if (f.bbox.minX > circleMaxX || f.bbox.maxX < circleMinX ||
            f.bbox.minY > circleMaxY || f.bbox.maxY < circleMinY) {
            return;
        }
        
        let isIntersecting = false;
        
        if (isPointInFeature(centerLat, centerLng, f)) {
            isIntersecting = true;
        } else {
            const geom = f.geometry;
            const checkRing = (ring) => {
                for (let i = 0; i < ring.length; i++) {
                    const pt = ring[i];
                    const dist = getDistance(centerLat, centerLng, pt[1], pt[0]);
                    if (dist <= radiusMeters) {
                        isIntersecting = true;
                        break;
                    }
                }
            };
            
            if (geom.type === 'Polygon') {
                geom.coordinates.forEach(ring => {
                    if (!isIntersecting) checkRing(ring);
                });
            } else if (geom.type === 'MultiPolygon') {
                geom.coordinates.forEach(poly => {
                    poly.forEach(ring => {
                        if (!isIntersecting) checkRing(ring);
                    });
                });
            }
        }
        
        if (isIntersecting) {
            intersectingFeatures.push(f);
        }
    });
    
    const municipalities = new Set();
    const tambons = new Set();
    const amphoes = new Set();
    
    intersectingFeatures.forEach(f => {
        const props = f.properties;
        const tambonName = props.tam_th;
        const amphoeName = props.amp_th;
        const provinceName = props.pro_th;
        
        const isBkk = provinceName.includes("กรุงเทพ");
        const tPrefix = isBkk ? "แขวง" : "ตำบล";
        const aPrefix = isBkk ? "เขต" : "อำเภอ";
        const pPrefix = isBkk ? "" : "จังหวัด";
        
        const formattedTambon = tambonName.startsWith(tPrefix) ? tambonName : tPrefix + tambonName;
        const formattedAmphoe = amphoeName.startsWith(aPrefix) ? amphoeName : aPrefix + amphoeName;
        
        tambons.add(`${formattedTambon} (${formattedAmphoe})`);
        amphoes.add(`${formattedAmphoe} (${pPrefix}${provinceName})`);
        
        if (isBkk) {
            municipalities.add("กรุงเทพมหานคร (เขตการปกครองพิเศษ)");
        } else {
            if (tambonName === "ในเมือง" && amphoeName.startsWith("เมือง")) {
                municipalities.add(`เทศบาลนคร${provinceName} หรือ เทศบาลเมือง`);
            } else {
                municipalities.add(`องค์การบริหารส่วนตำบล${tambonName} หรือ เทศบาลตำบล${tambonName}`);
            }
        }
    });
    
    return {
        municipalities: Array.from(municipalities),
        tambons: Array.from(tambons),
        amphoes: Array.from(amphoes)
    };
}

function scanHospitalsInRadius(centerLat, centerLng, radiusMeters) {
    if (!hospitalsData.length) return [];

    return hospitalsData
        .map((hospital) => ({
            ...hospital,
            distance: getDistance(centerLat, centerLng, hospital.lat, hospital.lng),
        }))
        .filter((hospital) => hospital.distance <= radiusMeters)
        .sort((a, b) => a.distance - b.distance);
}

function getSamplePointsInRadius(centerLat, centerLng, radiusMeters) {
    const points = [{ lat: centerLat, lng: centerLng }];
    const steps = radiusMeters > 3000 ? 12 : 8;

    for (let i = 0; i < steps; i++) {
        const angle = (2 * Math.PI * i) / steps;
        const dLat = (radiusMeters * Math.cos(angle)) / 111000;
        const dLng = (radiusMeters * Math.sin(angle)) / (111000 * Math.cos(centerLat * Math.PI / 180));
        points.push({ lat: centerLat + dLat, lng: centerLng + dLng });
    }

    return points;
}

function getFeatureCentroid(feature) {
    const geom = feature.geometry;
    let sumX = 0, sumY = 0, count = 0;

    const processRing = (ring) => {
        for (const [x, y] of ring) {
            sumX += x; sumY += y; count++;
        }
    };

    if (geom.type === 'Polygon') {
        geom.coordinates.forEach(ring => processRing(ring));
    } else if (geom.type === 'MultiPolygon') {
        geom.coordinates.forEach(poly => poly.forEach(ring => processRing(ring)));
    }

    return count > 0 ? { lat: sumY / count, lng: sumX / count } : null;
}

function scanVillagesInRadius(centerLat, centerLng, radiusMeters) {
    if (!subdistrictsGeoJSON) return [];

    const dLat = radiusMeters / 111000;
    const dLon = radiusMeters / (111000 * Math.cos(centerLat * Math.PI / 180));
    const bboxMinX = centerLng - dLon, bboxMaxX = centerLng + dLon;
    const bboxMinY = centerLat - dLat, bboxMaxY = centerLat + dLat;

    const results = [];

    for (const f of subdistrictsGeoJSON.features) {
        if (!f.bbox) continue;
        if (f.bbox.minX > bboxMaxX || f.bbox.maxX < bboxMinX ||
            f.bbox.minY > bboxMaxY || f.bbox.maxY < bboxMinY) continue;

        const centroid = getFeatureCentroid(f);
        if (!centroid) continue;

        const dist = getDistance(centerLat, centerLng, centroid.lat, centroid.lng);
        if (dist > radiusMeters) continue;

        const props = f.properties;
        const isBkk = (props.pro_th || '').includes('กรุงเทพ');
        const prefix = isBkk ? 'แขวง' : 'ตำบล';
        const ampPrefix = isBkk ? 'เขต' : 'อำเภอ';
        const tam = props.tam_th.startsWith(prefix) ? props.tam_th : prefix + props.tam_th;
        const amp = props.amp_th.startsWith(ampPrefix) ? props.amp_th : ampPrefix + props.amp_th;

        results.push({ name: tam, amphoe: amp, dist });
    }

    return results.sort((a, b) => a.dist - b.dist);
}


function renderRadiusScanResults(cat, hospitals, villages, villagesLoading = false) {
    const hasVillages = villages && villages.length > 0;
    const hasAny =
        cat.municipalities.length > 0 ||
        cat.tambons.length > 0 ||
        cat.amphoes.length > 0 ||
        hospitals.length > 0 ||
        hasVillages;

    if (!hasAny) {
        return `<div style="color: var(--text-muted); text-align: center; padding: 4px;">ไม่พบข้อมูลในรัศมีนี้</div>`;
    }

    let html = "";

    if (cat.municipalities.length > 0) {
        html += `<div>
            <b style="color: var(--text-primary); display: flex; align-items: center; gap: 4px;">
                <i class="fa-solid fa-building-shield" style="color: #10b981; font-size: 0.8rem;"></i>
                <span>หน่วยงานท้องถิ่น (อบต. / เทศบาล):</span>
            </b>
            <ul style="padding-left: 16px; margin-top: 4px; display: flex; flex-direction: column; gap: 3px; list-style-type: square; color: var(--text-secondary);">
                ${cat.municipalities.map((m) => `<li>${m}</li>`).join("")}
            </ul>
        </div>`;
    }

    if (hasVillages) {
        html += `<div>
            <b style="color: var(--text-primary); display: flex; align-items: center; gap: 4px;">
                <i class="fa-solid fa-house-chimney" style="color: #f97316; font-size: 0.8rem;"></i>
                <span>ตำบล / แขวง ในรัศมี (${villages.length}):</span>
            </b>
            <ul style="padding-left: 16px; margin-top: 4px; display: flex; flex-direction: column; gap: 3px; list-style-type: square; color: var(--text-secondary);">
                ${villages.map((v) => `<li>${v.name} <span style="color: var(--text-muted);">(${v.amphoe}, ${formatRadius(v.dist)})</span></li>`).join("")}
            </ul>
        </div>`;
    }

    if (cat.amphoes.length > 0) {
        html += `<div>
            <b style="color: var(--text-primary); display: flex; align-items: center; gap: 4px;">
                <i class="fa-solid fa-tree-city" style="color: #eab308; font-size: 0.8rem;"></i>
                <span>อำเภอ / เขต ในรัศมี:</span>
            </b>
            <ul style="padding-left: 16px; margin-top: 4px; display: flex; flex-direction: column; gap: 3px; list-style-type: square; color: var(--text-secondary);">
                ${cat.amphoes.map((a) => `<li>${a}</li>`).join("")}
            </ul>
        </div>`;
    }

    if (hospitals.length > 0) {
        html += `<div>
            <b style="color: var(--text-primary); display: flex; align-items: center; gap: 4px;">
                <i class="fa-solid fa-hospital" style="color: #dc2626; font-size: 0.8rem;"></i>
                <span>หน่วยบริการสุขภาพในรัศมี (${hospitals.length}):</span>
            </b>
            <ul style="padding-left: 16px; margin-top: 4px; display: flex; flex-direction: column; gap: 3px; list-style-type: square; color: var(--text-secondary);">
                ${hospitals.map((h) => `<li>${h.hosname} <span style="color: var(--text-muted);">(${h.typeLabel}, ${formatRadius(h.distance)})</span></li>`).join("")}
            </ul>
        </div>`;
    }

    return html;
}

function initSubdistrictLayer() {
    subdistrictLayer = L.geoJSON(null, {
        style: function(feature) {
            return {
                color: "var(--accent-color)",
                weight: 1.5,
                fillColor: "var(--accent-color)",
                fillOpacity: 0.08,
                dashArray: "3"
            };
        },
        onEachFeature: function(feature, layer) {
            const props = feature.properties;
            layer.bindTooltip(`<b>ตำบล${props.tam_th}</b><br>อ.${props.amp_th} จ.${props.pro_th}`, {
                sticky: false,
                className: 'gis-tooltip'
            });
            
            layer.on('mouseover', function() {
                layer.setStyle({
                    fillOpacity: 0.22,
                    weight: 2
                });
            });
            
            layer.on('mouseout', function() {
                subdistrictLayer.resetStyle(layer);
            });
            
            layer.on('click', function(e) {
                const lat = parseFloat(e.latlng.lat.toFixed(6));
                const lng = parseFloat(e.latlng.lng.toFixed(6));
                pinLatInput.value = lat;
                pinLngInput.value = lng;
                addNewPin(lat, lng, `ตำบล${props.tam_th}`);
                L.DomEvent.stopPropagation(e);
            });
        }
    });

    if (layerControl) {
        layerControl.addOverlay(subdistrictLayer, "แสดงขอบเขตตำบล (GIS)");
    }
    
    // Add layer directly to map so it is active by default
    subdistrictLayer.addTo(map);
    // Trigger initial render for current view
    updateBoundaryOverlay();
    
    map.on("moveend", updateBoundaryOverlay);
    map.on("overlayadd", function(e) {
        if (e.name === "แสดงขอบเขตตำบล (GIS)") {
            updateBoundaryOverlay();
        }
    });
}

// Function to dynamically update subdistrict layer based on bounds & zoom
function updateBoundaryOverlay() {
    if (!subdistrictLayer || !map.hasLayer(subdistrictLayer) || !subdistrictsGeoJSON) return;
    
    const zoom = map.getZoom();
    if (zoom < 10) {
        subdistrictLayer.clearLayers();
        return;
    }
    
    const bounds = map.getBounds();
    const filteredFeatures = subdistrictsGeoJSON.features.filter(f => {
        if (!f.bbox) return false;
        return (f.bbox.minX <= bounds.getEast() && f.bbox.maxX >= bounds.getWest() &&
                f.bbox.minY <= bounds.getNorth() && f.bbox.maxY >= bounds.getSouth());
    });

    // Draw larger polygons first so smaller / more specific tambons stay on top.
    filteredFeatures.sort((a, b) => getFeatureAreaSqKm(b) - getFeatureAreaSqKm(a));
    
    subdistrictLayer.clearLayers();
    subdistrictLayer.addData({
        type: "FeatureCollection",
        features: filteredFeatures
    });
}

// ==============================================================================
// 📍 Markers and Circles Management
// ==============================================================================
function createCustomMarkerIcon(color, reportType) {
    const rt = REPORT_TYPES[reportType] || REPORT_TYPES.general;
    const iconOverlay = `<div class="map-marker-report-icon" style="color: ${rt.color}; border-color: ${rt.color};"><i class="fa-solid ${rt.icon}"></i></div>`;
    return L.divIcon({
        className: 'custom-div-icon',
        html: `<div class="map-marker-pin" style="background-color: ${color}; position: relative;">${iconOverlay}</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
        popupAnchor: [0, -12]
    });
}

// ==============================================================================
// 🏷️ Pin Label Collision Detection
// ==============================================================================
function updateTooltipVisibility() {
    if (typeof pins === 'undefined' || pins.length === 0) return;
    
    const tooltips = [];
    pins.forEach(pin => {
        if (!pin.marker) return;
        const tooltip = pin.marker.getTooltip();
        if (tooltip && tooltip._container) {
            // Only consider if in map bounds
            if (map.getBounds().contains(pin.marker.getLatLng())) {
                tooltip._container.style.visibility = 'visible';
                tooltip._container.style.opacity = '1';
                tooltips.push(tooltip._container);
            } else {
                tooltip._container.style.visibility = 'hidden';
            }
        }
    });

    // Simple bounding box collision detection
    for (let i = 0; i < tooltips.length; i++) {
        const t1 = tooltips[i];
        if (t1.style.visibility === 'hidden') continue;
        const rect1 = t1.getBoundingClientRect();

        for (let j = i + 1; j < tooltips.length; j++) {
            const t2 = tooltips[j];
            if (t2.style.visibility === 'hidden') continue;
            const rect2 = t2.getBoundingClientRect();

            const padding = 2; // buffer
            const overlap = !(
                rect1.right + padding < rect2.left || 
                rect1.left - padding > rect2.right || 
                rect1.bottom + padding < rect2.top || 
                rect1.top - padding > rect2.bottom
            );
            
            if (overlap) {
                // Hide the overlapping tooltip
                t2.style.visibility = 'hidden';
                t2.style.opacity = '0';
            }
        }
    }
}

function addNewPin(lat, lng, label = "", radius = null, color = null, id = null, adminInfo = null, reportType = null) {
    const finalId = id || Date.now();
    const finalRadius = radius !== null ? parseFloat(radius) : parseFloat(pinRadiusInput.value) || 1000;
    const finalReportType = reportType || getSelectedReportType() || "general";
    const rt = REPORT_TYPES[finalReportType] || REPORT_TYPES.general;
    // Color: explicit override > current color input > report type default
    const finalColor = color || pinColorInput.value || rt.color;
    const finalLabel = label || pinLabelInput.value || `จุดปักหมุดที่ ${pins.length + 1}`;

    if (!label) {
        pinLabelInput.value = "";
    }

    const latlng = [lat, lng];

    // Create Circle
    const circle = L.circle(latlng, {
        radius: finalRadius,
        color: finalColor,
        fillColor: finalColor,
        fillOpacity: 0.28,
        weight: 2.5
    }).addTo(map);

    // Create Marker
    const marker = L.marker(latlng, {
        icon: createCustomMarkerIcon(finalColor, finalReportType),
        draggable: true,
        zIndexOffset: 1000,
    }).addTo(map);

    // Bind permanent tooltip
    marker.bindTooltip(finalLabel, {
        permanent: true,
        direction: "bottom",
        className: "pin-permanent-tooltip",
        offset: [0, 15]
    });
    
    setTimeout(updateTooltipVisibility, 100);

    const pinObj = {
        id: finalId,
        lat: lat,
        lng: lng,
        label: finalLabel,
        radius: finalRadius,
        color: finalColor,
        reportType: finalReportType,
        marker: marker,
        circle: circle,
        adminInfo: adminInfo || {
            localGov: "กำลังโหลดข้อมูล...",
            tambon: "",
            amphoe: "",
            province: ""
        }
    };

    updateMarkerPopup(marker, finalLabel, lat, lng, finalId, pinObj.adminInfo, finalReportType);

    // If adminInfo was not provided, fetch it asynchronously
    if (!adminInfo) {
        fetchAdminInfo(lat, lng).then(info => {
            pinObj.adminInfo = info;
            savePins();
            renderPinsList();
            updateMarkerPopup(marker, pinObj.label, pinObj.lat, pinObj.lng, pinObj.id, info, pinObj.reportType);
        });
    }

    // Drag events
    marker.on("drag", (event) => {
        const position = marker.getLatLng();
        circle.setLatLng(position);
        
        const newLat = parseFloat(position.lat.toFixed(6));
        const newLng = parseFloat(position.lng.toFixed(6));
        pinObj.lat = newLat;
        pinObj.lng = newLng;
        
        pinObj.adminInfo = {
            localGov: "กำลังโหลดข้อมูล...",
            tambon: "",
            amphoe: "",
            province: ""
        };
        updateMarkerPopup(marker, pinObj.label, newLat, newLng, finalId, pinObj.adminInfo, pinObj.reportType);
    });

    marker.on("dragend", (event) => {
        const position = marker.getLatLng();
        const newLat = parseFloat(position.lat.toFixed(6));
        const newLng = parseFloat(position.lng.toFixed(6));
        
        fetchAdminInfo(newLat, newLng).then(info => {
            pinObj.adminInfo = info;
            savePins();
            renderPinsList();
            updateMarkerPopup(marker, pinObj.label, newLat, newLng, finalId, info, pinObj.reportType);
        });
    });

    pins.push(pinObj);
    savePins();
    renderPinsList();
    
    // Re-apply filter so the new pin shows/hides correctly
    applyReportFilter();
    
    if (!label) {
        map.panTo(latlng);
    }

    // Auto-trigger scan for newly placed pin
    setTimeout(() => {
        const cards = document.querySelectorAll(".pin-card");
        for (const card of cards) {
            if (card.dataset.id === finalId) {
                triggerPinScan(pinObj, card);
                break;
            }
        }
    }, 200);

    return pinObj;
}

function updateMarkerPopup(marker, label, lat, lng, id, adminInfo = null, reportType = "general") {
    const rt = REPORT_TYPES[reportType] || REPORT_TYPES.general;
    const reportBadgeHtml = `
        <div style="margin-bottom: 8px;">
            <span class="report-type-badge" style="color: ${rt.color}; background: color-mix(in srgb, ${rt.color} 12%, transparent);">
                <i class="fa-solid ${rt.icon}"></i>
                ${rt.label}
            </span>
        </div>
    `;
    let adminHtml = "";
    if (adminInfo) {
        const isLoc = adminInfo.localGov && !adminInfo.localGov.includes("กำลังโหลด");
        const localGovColor = isLoc && adminInfo.localGov.includes("เทศบาล") 
            ? "#eab308" 
            : isLoc && adminInfo.localGov.includes("องค์การบริหารส่วนตำบล")
                ? "#10b981" 
                : "#3b82f6";
        
        adminHtml = `
            <div class="popup-admin-info" style="margin-top: 8px; border-top: 1px dashed var(--border-color); padding-top: 8px; font-size: 0.75rem; color: var(--text-secondary);">
                <div style="margin-bottom: 4px; display: flex; align-items: center; gap: 6px;">
                    <i class="fa-solid fa-building-shield" style="color: ${localGovColor}; font-size: 0.85rem;"></i>
                    <span><b>พื้นที่ดูแล:</b> <span style="color: var(--text-primary); font-weight: 600;">${adminInfo.localGov}</span></span>
                </div>
                ${adminInfo.tambon ? `
                <div style="display: flex; align-items: center; gap: 6px;">
                    <i class="fa-solid fa-map-location-dot" style="color: var(--text-muted);"></i>
                    <span>${adminInfo.tambon} ${adminInfo.amphoe} ${adminInfo.province}</span>
                </div>` : ''}
            </div>
        `;
    }
    const popupContent = `
        <div class="popup-details" style="min-width: 220px;">
            ${reportBadgeHtml}
            <div class="popup-title" style="font-size: 0.9rem; font-weight: 700; margin-bottom: 2px;">${label}</div>
            <div class="popup-subtitle" style="font-size: 0.72rem; color: var(--text-muted); font-family: monospace;">พิกัด: ${lat.toFixed(6)}, ${lng.toFixed(6)}</div>
            ${adminHtml}
            <div class="popup-actions" style="margin-top: 8px; border-top: 1px solid var(--border-color); padding-top: 6px; display: flex; justify-content: flex-end;">
                <button class="text-btn text-danger popup-delete-btn" onclick="deletePin(${id})" style="font-size: 0.75rem;">
                    <i class="fa-solid fa-trash-can"></i> ลบหมุด
                </button>
            </div>
        </div>
    `;
    marker.bindPopup(popupContent);
}

// Delete a single pin
window.deletePin = function(id) {
    const index = pins.findIndex(p => p.id === id);
    if (index !== -1) {
        const pin = pins[index];
        map.removeLayer(pin.marker);
        map.removeLayer(pin.circle);
        pins.splice(index, 1);
        savePins();
        renderPinsList();
    }
};

// ==============================================================================
// 📋 UI List Sync
// ==============================================================================
function renderPinsList() {
    pinsCountEl.textContent = pins.length;
    
    if (pins.length === 0) {
        pinsList.innerHTML = `
            <div class="empty-state">
                <i class="fa-solid fa-map-pin"></i>
                <p>ยังไม่มีการปักหมุด</p>
                <span>คลิกบนแผนที่โดยตรง หรือระบุพิกัดด้านบนเพื่อเพิ่มหมุด</span>
            </div>
        `;
        clearAllBtn.classList.add("hidden");
        return;
    }

    clearAllBtn.classList.remove("hidden");
    pinsList.innerHTML = "";

    pins.forEach(pin => {
        const card = document.createElement("div");
        card.className = "pin-card";
        card.dataset.id = pin.id;

        const adminText = pin.adminInfo ? pin.adminInfo.localGov : "กำลังโหลดข้อมูล...";
        const adminAddr = pin.adminInfo ? `${pin.adminInfo.tambon} ${pin.adminInfo.amphoe} ${pin.adminInfo.province}`.trim() : "";
        
        const isLoc = pin.adminInfo && !pin.adminInfo.localGov.includes("กำลังโหลด");
        const localGovColor = isLoc && adminText.includes("เทศบาล") 
            ? "#eab308" 
            : isLoc && adminText.includes("องค์การบริหารส่วนตำบล")
                ? "#10b981" 
                : "#3b82f6";

        const rt = REPORT_TYPES[pin.reportType] || REPORT_TYPES.general;

        card.innerHTML = `
            <div class="pin-card-header">
                <input type="text" class="pin-title-edit" value="${pin.label}" title="คลิกเพื่อแก้ไขชื่อ" />
                <div class="pin-actions">
                    <button class="card-btn delete-btn" title="ลบหมุด"><i class="fa-solid fa-trash-can"></i></button>
                </div>
            </div>
            <div style="margin: 3px 0 5px;">
                <span class="report-type-badge" style="color: ${rt.color}; background: color-mix(in srgb, ${rt.color} 12%, transparent);">
                    <i class="fa-solid ${rt.icon}"></i>
                    ${rt.label}
                </span>
            </div>
            <div class="pin-coords-text">Lat: ${pin.lat.toFixed(6)}, Lng: ${pin.lng.toFixed(6)}</div>
            <div class="pin-admin-area" style="font-size: 0.75rem; margin-top: 4px; display: flex; flex-direction: column; gap: 2px; border-top: 1px dashed var(--border-color); padding-top: 6px;">
                <span style="font-weight: 600; display: flex; align-items: center; gap: 5px;">
                    <i class="fa-solid fa-building-shield" style="color: ${localGovColor}; font-size: 0.8rem;"></i>
                    <span style="color: var(--text-primary);">${adminText}</span>
                </span>
                ${adminAddr ? `
                <span style="color: var(--text-muted); font-size: 0.7rem; display: flex; align-items: center; gap: 5px; padding-left: 2px;">
                    <i class="fa-solid fa-map-location-dot" style="font-size: 0.75rem;"></i>
                    <span>${adminAddr}</span>
                </span>` : ''}
            </div>
            
            <!-- Scan Radius Button -->
            <button class="secondary-btn radius-scan-btn" style="margin-top: 8px; font-size: 0.72rem; padding: 6px 8px; border-radius: 6px; display: flex; align-items: center; justify-content: center; gap: 5px; width: 100%; border: 1px solid var(--border-color); background-color: var(--bg-primary);">
                <i class="fa-solid fa-radar" style="color: var(--accent-color);"></i>
                <span>ตรวจสอบพื้นที่ในรัศมี (${formatRadius(pin.radius)})</span>
            </button>
            <div class="radius-scan-results hidden" style="margin-top: 8px; border-top: 1px dashed var(--border-color); padding-top: 8px; font-size: 0.75rem; display: flex; flex-direction: column; gap: 8px;"></div>
            
            <div class="pin-card-controls" style="margin-top: 8px;">
                <div class="slider-group">
                    <label>รัศมี:</label>
                    <input type="range" class="radius-slider" min="10" max="50000" step="10" value="${pin.radius}" />
                    <span class="radius-value-indicator">${formatRadius(pin.radius)}</span>
                </div>
                <div class="slider-group">
                    <label>สี:</label>
                    <input type="color" class="color-picker" value="${pin.color}" style="width: 50px; height: 24px; border: none; border-radius: 4px; padding: 0;" />
                </div>
            </div>
        `;

        // Event: Edit Label
        const titleInput = card.querySelector(".pin-title-edit");
        titleInput.addEventListener("input", (e) => {
            pin.label = e.target.value || `จุดปักหมุดที่ ${pins.indexOf(pin) + 1}`;
            updateMarkerPopup(pin.marker, pin.label, pin.lat, pin.lng, pin.id, pin.adminInfo, pin.reportType);
            pin.marker.setTooltipContent(pin.label);
            updateTooltipVisibility();
        });
        titleInput.addEventListener("change", (e) => {
            pin.label = e.target.value.trim() || `จุดปักหมุดที่ ${pins.indexOf(pin) + 1}`;
            titleInput.value = pin.label;
            updateMarkerPopup(pin.marker, pin.label, pin.lat, pin.lng, pin.id, pin.adminInfo, pin.reportType);
            pin.marker.setTooltipContent(pin.label);
            setTimeout(updateTooltipVisibility, 50);
            savePins();
        });


        // Event: Delete Pin
        card.querySelector(".delete-btn").addEventListener("click", () => {
            deletePin(pin.id);
        });

        // Event: Adjust Radius Slider
        const radiusSlider = card.querySelector(".radius-slider");
        const radiusIndicator = card.querySelector(".radius-value-indicator");
        const scanBtnText = card.querySelector(".radius-scan-btn span");
        
        radiusSlider.addEventListener("input", (e) => {
            const val = parseFloat(e.target.value);
            radiusIndicator.textContent = formatRadius(val);
            pin.radius = val;
            pin.circle.setRadius(val);
            pin.scanResultsCache = null; // Clear cache on radius change
            if (scanBtnText) {
                scanBtnText.textContent = `ตรวจสอบพื้นที่ในรัศมี (${formatRadius(val)})`;
            }
        });
        radiusSlider.addEventListener("change", () => {
            savePins();
        });

        // Event: Adjust Color Picker
        const colorPicker = card.querySelector(".color-picker");
        colorPicker.addEventListener("input", (e) => {
            const color = e.target.value;
            pin.color = color;
            pin.circle.setStyle({ color: color, fillColor: color });
            pin.marker.setIcon(createCustomMarkerIcon(color, pin.reportType));
            savePins();
        });

        // Event: Radius Scan Button (Local GIS Scan)
        const scanBtn = card.querySelector(".radius-scan-btn");
        const scanResults = card.querySelector(".radius-scan-results");
        
        scanBtn.addEventListener("click", () => {
            if (!scanResults.classList.contains("hidden")) {
                scanResults.classList.add("hidden");
                return;
            }
            triggerPinScan(pin, card);
        });

        pinsList.appendChild(card);
    });
}

function triggerPinScan(pin, card) {
    const scanResults = card ? card.querySelector(".radius-scan-results") : null;
    if (!scanResults) return;

    scanResults.classList.remove("hidden");

    function runLocalScan() {
        const cat = scanBoundariesLocally(pin.lat, pin.lng, pin.radius);
        const hospitals = scanHospitalsInRadius(pin.lat, pin.lng, pin.radius);
        const villages = scanVillagesInRadius(pin.lat, pin.lng, pin.radius);

        pin.scanResultsCache = {
            villages: villages.map(v => ({ "ชื่อ": `${v.name} (${v.amphoe})`, "ระยะทาง_เมตร": Math.round(v.dist) }))
        };

        scanResults.innerHTML = renderRadiusScanResults(cat, hospitals, villages, false);
    }

    if (!subdistrictsGeoJSON || !hospitalsLoaded) {
        scanResults.innerHTML = `<div style="color: var(--text-muted); text-align: center; padding: 6px;"><i class="fa-solid fa-spinner fa-spin" style="margin-right: 5px;"></i> กำลังโหลดข้อมูลระบบ GIS พื้นหลัง...</div>`;
        let checkInterval = setInterval(() => {
            if (subdistrictsGeoJSON && hospitalsLoaded) {
                clearInterval(checkInterval);
                runLocalScan();
            }
        }, 500);
        return;
    }

    runLocalScan();
}

// Clear all pins
clearAllBtn.addEventListener("click", () => {
    if (confirm("คุณต้องการลบหมุดทั้งหมดใช่หรือไม่?")) {
        pins.forEach(pin => {
            map.removeLayer(pin.marker);
            map.removeLayer(pin.circle);
        });
        pins = [];
        savePins();
        renderPinsList();
    }
});

// ==============================================================================
// 💾 Data Storage — Server-Side JSON File via REST API
// ==============================================================================
const API_URL = "/api/pins";

function serializePins() {
    return pins.map(p => ({
        id: p.id,
        lat: p.lat,
        lng: p.lng,
        label: p.label,
        radius: p.radius,
        color: p.color,
        reportType: p.reportType || "general",
        adminInfo: p.adminInfo
    }));
}

function savePins() {
    const payload = JSON.stringify(serializePins());
    fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload
    }).catch(err => {
        console.warn("Server save failed, falling back to localStorage:", err);
        localStorage.setItem(pinsLocalStorageKey, payload);
    });
}

async function loadPins() {
    try {
        // 1️⃣ Try server first
        const resp = await fetch(API_URL);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const serverPins = await resp.json();

        if (Array.isArray(serverPins) && serverPins.length > 0) {
            // Check localStorage for any pins that might not be on server
            const stored = localStorage.getItem(pinsLocalStorageKey);
            if (stored) {
                const rawList = JSON.parse(stored);
                if (Array.isArray(rawList) && rawList.length > 0) {
                    // Merge: add any pins from localStorage that aren't already on server
                    const serverIds = new Set(serverPins.map(p => p.id));
                    let mergedCount = 0;
                    rawList.forEach(p => {
                        if (!serverIds.has(p.id)) {
                            serverPins.push(p);
                            mergedCount++;
                        }
                    });
                    if (mergedCount > 0) {
                        console.log(`🔄 Merged ${mergedCount} pin(s) from localStorage into server data`);
                    }
                }
            }
            serverPins.forEach(p => {
                addNewPin(p.lat, p.lng, p.label, p.radius, p.color, p.id, p.adminInfo, p.reportType || "general");
            });
            // Clear any stale localStorage data
            localStorage.removeItem(pinsLocalStorageKey);
            console.log(`✅ Loaded ${serverPins.length} pin(s) from server (pins.json)`);
        } else {
            // 2️⃣ Server returned empty — check localStorage migration
            const stored = localStorage.getItem(pinsLocalStorageKey);
            if (stored) {
                const rawList = JSON.parse(stored);
                if (Array.isArray(rawList) && rawList.length > 0) {
                    console.log(`🔄 Migrating ${rawList.length} pin(s) from localStorage → server...`);
                    rawList.forEach(p => {
                        addNewPin(p.lat, p.lng, p.label, p.radius, p.color, p.id, p.adminInfo, p.reportType || "general");
                    });
                    // Save migrated pins to server and clear localStorage
                    savePins();
                    localStorage.removeItem(pinsLocalStorageKey);
                    console.log("✅ Migration complete — data saved to pins.json");
                }
            }
        }
    } catch (err) {
        // 3️⃣ Server unreachable — fallback to localStorage
        console.warn("⚠️ Server unavailable, loading from localStorage:", err);
        try {
            const stored = localStorage.getItem(pinsLocalStorageKey);
            if (stored) {
                const rawList = JSON.parse(stored);
                rawList.forEach(p => {
                    addNewPin(p.lat, p.lng, p.label, p.radius, p.color, p.id, p.adminInfo, p.reportType || "general");
                });
            }
        } catch (e2) {
            console.error("Failed to load from localStorage too:", e2);
        }
    }
    // Apply filter after pins are loaded (server or localStorage)
    console.log(`[DBG] Total pins loaded: ${pins.length}`);
    applyReportFilter();
}


// Export pins
exportBtn.addEventListener("click", () => {
    if (pins.length === 0) {
        alert("ยังไม่มีพิกัดปักหมุดเพื่อส่งออกข้อมูล");
        return;
    }

    const exportData = [];

    for (const p of pins) {
        const rt = REPORT_TYPES[p.reportType || "general"] || REPORT_TYPES.general;
        
        let areaNames = [];
        let hospitalsData = [];
        
        if (subdistrictsGeoJSON && hospitalsLoaded) {
            const cat = scanBoundariesLocally(p.lat, p.lng, p.radius);
            if (cat && cat.municipalities) {
                areaNames = [
                    ...cat.municipalities,
                    ...(cat.tambons || []).map(t => "ตำบล" + t),
                    ...(cat.amphoes || []).map(a => "อำเภอ" + a)
                ];
            }
            
            const hospitals = scanHospitalsInRadius(p.lat, p.lng, p.radius) || [];
            hospitalsData = hospitals.map(h => ({
                "ชื่อ": h.hosname,
                "ระยะทาง_เมตร": Math.round(h.distance)
            }));
        }

        const villagesData = p.scanResultsCache ? p.scanResultsCache.villages : [];

        exportData.push({
            "รหัสอ้างอิง": p.id,
            "ชื่อหมุด": p.label,
            "ละติจูด": p.lat,
            "ลองจิจูด": p.lng,
            "รัศมี_เมตร": p.radius,
            "สี": p.color,
            "ประเภทรายงาน_รหัส": p.reportType || "general",
            "ประเภทรายงาน_ชื่อ": rt.label,
            "ข้อมูลการปกครอง": p.adminInfo ? {
                "พื้นที่ดูแล": p.adminInfo.localGov,
                "ตำบล_แขวง": p.adminInfo.tambon,
                "อำเภอ_เขต": p.adminInfo.amphoe,
                "จังหวัด": p.adminInfo.province
            } : null,
            "ผลการตรวจสอบรัศมี": {
                "องค์กรปกครองส่วนท้องถิ่น_ที่อยู่ในรัศมี": areaNames,
                "โรงพยาบาล_อนามัย_ในรัศมี": hospitalsData,
                "หมู่บ้าน_ชุมชน_ในรัศมี": villagesData
            }
        });
    }

    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(exportData, null, 2));
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `map_pins_${Date.now()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
});

// Import pins
importFileInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
        try {
            const importedList = JSON.parse(event.target.result);
            if (!Array.isArray(importedList)) {
                throw new Error("โครงสร้างไฟล์ข้อมูลไม่ถูกต้อง (ต้องเป็น Array)");
            }
            
            if (confirm(`พบข้อมูลพิกัดจำนวน ${importedList.length} รายการ คุณต้องการนำเข้ามาเพิ่มใช่หรือไม่?`)) {
                importedList.forEach(p => {
                    const lat = p.lat !== undefined ? p.lat : p["ละติจูด"];
                    const lng = p.lng !== undefined ? p.lng : p["ลองจิจูด"];
                    const label = p.label !== undefined ? p.label : p["ชื่อหมุด"];
                    const radius = p.radius !== undefined ? p.radius : p["รัศมี_เมตร"];
                    const color = p.color !== undefined ? p.color : p["สี"];
                    const reportType = p.reportType !== undefined ? p.reportType : p["ประเภทรายงาน_รหัส"];
                    
                    let adminInfo = p.adminInfo;
                    if (!adminInfo && p["ข้อมูลการปกครอง"]) {
                        adminInfo = {
                            localGov: p["ข้อมูลการปกครอง"]["พื้นที่ดูแล"] || "",
                            tambon: p["ข้อมูลการปกครอง"]["ตำบล_แขวง"] || "",
                            amphoe: p["ข้อมูลการปกครอง"]["อำเภอ_เขต"] || "",
                            province: p["ข้อมูลการปกครอง"]["จังหวัด"] || ""
                        };
                    }

                    const id = p.id !== undefined ? p.id : p["รหัสอ้างอิง"];

                    if (lat && lng) {
                        addNewPin(
                            parseFloat(lat), 
                            parseFloat(lng), 
                            label || "", 
                            radius || null, 
                            color || null,
                            id || null,
                            adminInfo || null,
                            reportType || "general"
                        );
                    }
                });
                
                if (pins.length > 0) {
                    const lastPin = pins[pins.length - 1];
                    map.flyTo([lastPin.lat, lastPin.lng], 11);
                }
            }
        } catch (err) {
            alert("ไม่สามารถนำเข้าไฟล์ได้: " + err.message);
        }
        importFileInput.value = "";
    };
    reader.readAsText(file);
});

// ==============================================================================
// 🎯 Geolocation (GPS) Core Logic
// ==============================================================================
function getGPSPosition() {
    return new Promise((resolve, reject) => {
        if (!navigator.geolocation) {
            reject(new Error("browser_not_supported"));
            return;
        }
        
        navigator.geolocation.getCurrentPosition(
            (position) => {
                resolve({
                    lat: parseFloat(position.coords.latitude.toFixed(6)),
                    lng: parseFloat(position.coords.longitude.toFixed(6)),
                    accuracy: position.coords.accuracy
                });
            },
            (error) => {
                reject(error);
            },
            {
                enableHighAccuracy: true,
                timeout: 10000,
                maximumAge: 0
            }
        );
    });
}

function handleGPSError(error) {
    console.error("GPS error:", error);
    let msg = "เกิดข้อผิดพลาดในการดึงตำแหน่งพิกัด: ";
    if (error.message === "browser_not_supported") {
        msg = "เบราว์เซอร์ของคุณไม่รองรับบริการค้นหาตำแหน่งพิกัด (Geolocation)";
    } else if (error.code === 1) { // PERMISSION_DENIED
        msg = "ไม่สามารถเข้าถึงตำแหน่งของคุณได้ กรุณาอนุญาตสิทธิ์การเข้าถึงพิกัด (GPS) ในเบราว์เซอร์ของคุณ\n\n*หมายเหตุ: หากใช้งานบนมือถือ ต้องใช้การเชื่อมต่อแบบปลอดภัย (HTTPS) เท่านั้น";
    } else if (error.code === 2) { // POSITION_UNAVAILABLE
        msg = "ไม่สามารถระบุตำแหน่งพิกัดของคุณได้ในขณะนี้ กรุณาเปิดสัญญาณ GPS บนอุปกรณ์ของคุณ";
    } else if (error.code === 3) { // TIMEOUT
        msg = "การค้นหาตำแหน่งพิกัดหมดเวลา (Timeout) กรุณาลองใหม่อีกครั้ง";
    } else {
        msg += error.message || "ไม่ทราบสาเหตุ";
    }
    alert(msg);
}

function setupGPSEvents() {
    if (gpsAutofillBtn) {
        gpsAutofillBtn.addEventListener("click", () => {
            const originalContent = gpsAutofillBtn.innerHTML;
            gpsAutofillBtn.disabled = true;
            gpsAutofillBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> กำลังดึงพิกัด...`;
            
            getGPSPosition()
                .then(pos => {
                    pinLatInput.value = pos.lat;
                    pinLngInput.value = pos.lng;
                    map.flyTo([pos.lat, pos.lng], 14);
                })
                .catch(err => {
                    handleGPSError(err);
                })
                .finally(() => {
                    gpsAutofillBtn.disabled = false;
                    gpsAutofillBtn.innerHTML = originalContent;
                });
        });
    }

    if (fabGps) {
        fabGps.addEventListener("click", () => {
            const originalContent = fabGps.innerHTML;
            fabGps.disabled = true;
            fabGps.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
            
            getGPSPosition()
                .then(pos => {
                    // Update input values
                    pinLatInput.value = pos.lat;
                    pinLngInput.value = pos.lng;
                    
                    // Add pin directly
                    const addedPin = addNewPin(pos.lat, pos.lng, "ตำแหน่งปัจจุบันของฉัน (GPS)");
                    
                    // Fly to position and open its popup
                    map.flyTo([pos.lat, pos.lng], 14);
                    setTimeout(() => {
                        if (addedPin && addedPin.marker) {
                            addedPin.marker.openPopup();
                        }
                    }, 500);
                    
                    // Close sidebar overlay on mobile if open
                    if (window.innerWidth <= 768 && sidebarEl && sidebarEl.classList.contains("open")) {
                        sidebarEl.classList.remove("open");
                        if (sidebarOverlay) {
                            sidebarOverlay.classList.remove("active");
                            sidebarOverlay.style.opacity = "0";
                            setTimeout(() => { sidebarOverlay.style.display = "none"; }, 300);
                        }
                        if (menuIcon) menuIcon.className = "fa-solid fa-bars";
                    }
                })
                .catch(err => {
                    handleGPSError(err);
                })
                .finally(() => {
                    fabGps.disabled = false;
                    fabGps.innerHTML = originalContent;
                });
        });
    }
}

// ==============================================================================
// 🔍 Location Geocoding (OSM Nominatim)
// ==============================================================================
function setupEventListeners() {
    setupGPSEvents();
    
    addPinBtn.addEventListener("click", () => {
        const lat = parseFloat(pinLatInput.value);
        const lng = parseFloat(pinLngInput.value);
        if (isNaN(lat) || isNaN(lng)) {
            alert("กรุณากรอกพิกัดละติจูดและลองจิจูดให้ถูกต้อง");
            return;
        }
        addNewPin(lat, lng);
    });

    searchInput.addEventListener("keypress", (e) => {
        if (e.key === "Enter") {
            performSearch();
        }
    });

    searchBtn.addEventListener("click", () => {
        performSearch();
    });

    document.addEventListener("click", (e) => {
        if (!searchInput.contains(e.target) && !searchResultsPanel.contains(e.target)) {
            searchResultsPanel.classList.add("hidden");
        }
    });
}

function performSearch() {
    const query = searchInput.value.trim();
    if (!query) return;

    const coordPattern = /^([-+]?\d{1,2}(?:\.\d+)?),\s*([-+]?\d{1,3}(?:\.\d+)?)$/;
    const coordMatch = query.match(coordPattern);
    if (coordMatch) {
        const lat = parseFloat(coordMatch[1]);
        const lng = parseFloat(coordMatch[2]);
        map.flyTo([lat, lng], 13);
        addNewPin(lat, lng, `ค้นหาพิกัด: ${query}`);
        searchInput.value = "";
        return;
    }

    searchBtn.disabled = true;
    searchBtn.textContent = "...";
    
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5`;
    
    fetch(url)
        .then(resp => {
            if (!resp.ok) throw new Error("Network response error");
            return resp.json();
        })
        .then(results => {
            renderSearchResults(results);
        })
        .catch(err => {
            console.error("Geocoding failed", err);
            alert("การค้นหาล้มเหลว กรุณาลองใหม่อีกครั้ง");
        })
        .finally(() => {
            searchBtn.disabled = false;
            searchBtn.textContent = "ค้นหา";
        });
}

function renderSearchResults(results) {
    searchResultsPanel.innerHTML = "";
    
    if (results.length === 0) {
        searchResultsPanel.innerHTML = `<div style="padding: 12px; font-size: 0.8rem; text-align: center; color: var(--text-secondary);">ไม่พบสถานที่ดังกล่าว</div>`;
        searchResultsPanel.classList.remove("hidden");
        return;
    }

    results.forEach(item => {
        const lat = parseFloat(item.lat);
        const lon = parseFloat(item.lon);
        const name = item.display_name;
        
        const resultItem = document.createElement("div");
        resultItem.className = "search-result-item";
        
        const nameParts = name.split(",");
        const shortName = nameParts[0] + (nameParts[1] ? `, ${nameParts[1]}` : "");

        resultItem.innerHTML = `
            <span class="place-title">${shortName}</span>
            <span class="place-coords">${lat.toFixed(5)}, ${lon.toFixed(5)}</span>
        `;
        
        resultItem.addEventListener("click", () => {
            map.flyTo([lat, lon], 13);
            addNewPin(lat, lon, shortName);
            searchResultsPanel.classList.add("hidden");
            searchInput.value = "";
        });

        searchResultsPanel.appendChild(resultItem);
    });

    searchResultsPanel.classList.remove("hidden");
}

function formatRadius(meters) {
    if (meters >= 1000) {
        return `${(meters / 1000).toFixed(1)} กม.`;
    }
    return `${meters} ม.`;
}
