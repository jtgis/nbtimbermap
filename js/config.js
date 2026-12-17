/* ==========================================================================
   config.js - Data source addresses, unit factors and species names
   ========================================================================== */

const TimberConfig = (function () {
    'use strict';

    const GNB_ERD = 'https://gis-erd-der.gnb.ca/server/rest/services';
    const GEONB_IMG = 'https://geonb.snb.ca/image/rest/services/Elevation';
    const AGOL_GNB = 'https://services1.arcgis.com/FL5mK6SaHgaNtxWY/arcgis/rest/services';

    const URLS = {
        // Property Assessment Numbers (Service New Brunswick, via GeoNB)
        PAN_SERVICE: 'https://geonb.snb.ca/arcgis/rest/services/GeoNB_SNB_Pan/MapServer',
        PAN_LAYER:   'https://geonb.snb.ca/arcgis/rest/services/GeoNB_SNB_Pan/MapServer/0',

        // Forest inventory stands (Department of Natural Resources and Energy
        // Development). The old gis-erd-der .../gisserver/.../OpenData/Forest_R*
        // services were retired; GNB now publishes the same layers on ArcGIS Online.
        FOREST: [
            AGOL_GNB + '/Forestry_R_1_2_gdb/FeatureServer/0',
            AGOL_GNB + '/Forestry_R_3_4_5_gdb/FeatureServer/0',
            AGOL_GNB + '/Forest_R6_7/FeatureServer/0'
        ],
        WETLAND:    GNB_ERD + '/OpenData/Wetland/FeatureServer/0',
        NON_FOREST: GNB_ERD + '/OpenData/Non_Forest/FeatureServer/0',

        // Enhanced Forest Inventory rasters (20 m pixels)
        EFI: {
            NMV:   GNB_ERD + '/Enhanced_Forest_Inventory/Net_Merchantable_Volume/ImageServer',
            BA:    GNB_ERD + '/Enhanced_Forest_Inventory/Basal_Area/ImageServer',
            MBA:   GNB_ERD + '/Enhanced_Forest_Inventory/Merchantable_Basal_Area/ImageServer',
            LH:    GNB_ERD + '/Enhanced_Forest_Inventory/Loreys_Height/ImageServer',
            HT100: GNB_ERD + '/Enhanced_Forest_Inventory/Mean_Height_Thickest_100/ImageServer',
            QMD:   GNB_ERD + '/Enhanced_Forest_Inventory/Quadratic_Mean_Diameter/ImageServer',
            MQMD:  GNB_ERD + '/Enhanced_Forest_Inventory/Merchantable_Quadratic_Mean_Diameter/ImageServer'
        },

        // LiDAR products
        DEM:       GEONB_IMG + '/DEM_Shaded_Relief_MNE_Relief_Ombre/ImageServer',
        DSM:       GEONB_IMG + '/DSM_Raw_MNT_Brut/ImageServer',
        HILLSHADE: GEONB_IMG + '/DEM_Hillshade_Multi_MNE_Ombrage_Multiple/ImageServer',
        SLOPE:     GEONB_IMG + '/DEM_Slope_Degree_MNE_Pente_Degre/ImageServer',
        CHM:       GNB_ERD + '/LidarProducts/CanopyHeightModel/ImageServer',
        DTW:       GNB_ERD + '/DepthToWaterTable/DepthToWaterTable/ImageServer',

        NB_OUTLINE: 'https://services6.arcgis.com/MgHatnn8VBHh0mIt/ArcGIS/rest/services/Canada_Province_Boundary/FeatureServer/2/query'
            + '?where=PRENAME%3D%27New%20Brunswick%27&outFields=PRENAME&outSR=4326&returnGeometry=true&f=geojson'
            + '&maxAllowableOffset=0.005&geometryPrecision=4'
    };

    // ---- Units ----
    const HA_TO_ACRES = 2.4710538;

    // A cord is a stacked pile 4 ft x 4 ft x 8 ft = 128 ft3 = 3.6246 m3 of
    // wood, bark AND air. The EFI rasters give net merchantable volume, which
    // is SOLID wood, so it has to be converted with a stacked-to-solid factor.
    // Nova Scotia Scaling Manual (s. 12.7) expansion factors: softwood 1.60,
    // hardwood 1.75 stacked m3 per solid m3.
    const CORD_STACKED_M3 = 3.6246;
    const EXPANSION = { softwood: 1.60, hardwood: 1.75 };
    const CORDS_PER_SOLID_M3 = {
        softwood: EXPANSION.softwood / CORD_STACKED_M3,   // ~0.441
        hardwood: EXPANSION.hardwood / CORD_STACKED_M3    // ~0.483
    };

    // Raster statistics: shrink each polygon by half a 20 m EFI pixel so
    // pixels that are mostly outside the parcel don't pull the average.
    const EDGE_BUFFER_M = 10;

    // Forest stand outlines are only drawn from this zoom (they are heavy)
    const STANDS_MIN_ZOOM = 13;

    // ---- Species (NB Forest Inventory species codes) ----
    // Short names for the report; the full official list is in FULL below.
    const SPECIES = {
        AL: 'Speckled alder', AP: 'Austrian pine', AS: 'Ash', BA: 'Basswood',
        BC: 'Black cherry', BE: 'Beech', BF: 'Balsam fir', BH: 'Black ash',
        BI: 'White/grey birch', BL: 'Black locust', BO: 'Bur oak',
        BP: 'Balsam poplar', BS: 'Black spruce', BU: 'Butternut',
        DF: 'Dead fir (merch.)', DP: 'Dead pine (merch.)', DS: 'Dead spruce (merch.)',
        EB: 'European birch', EC: 'Eastern white cedar', EH: 'Eastern hemlock',
        EL: 'European larch', EM: 'American elm', FD: 'Douglas fir',
        FS: 'Fir–spruce (fir-dom.)', GA: 'Green ash', GB: 'Grey birch',
        HL: 'Honey locust', HW: 'Mixed hardwoods', IH: 'Intolerant hardwoods',
        IR: 'Ironwood', JF: 'Japanese fir', JL: 'Japanese larch', JP: 'Jack pine',
        LA: 'Largetooth aspen', LP: 'Lodgepole pine', MA: 'Maple (red/sugar)',
        MS: 'Multiple species', MT: 'Mountain maple', NC: 'Non-commercial hardwoods',
        NR: 'Natural regeneration', NS: 'Norway spruce', OA: 'Oak',
        OH: 'Other hardwoods', OS: 'Other softwoods', PC: 'Pin cherry',
        PI: 'Pine (jack/red/white)', PO: 'Poplar', PS: 'Scots pine',
        RM: 'Red maple', RO: 'Red oak', RP: 'Red pine', RS: 'Red spruce',
        SF: 'Spruce–fir (spruce-dom.)', SI: 'Silver maple', SM: 'Sugar maple',
        SP: 'Red/white spruce', ST: 'Striped maple', SW: 'Mixed softwoods',
        TA: 'Trembling aspen', TH: 'Tolerant hardwoods', TL: 'Eastern larch (tamarack)',
        WA: 'White ash', WB: 'White birch', WC: 'Western redcedar',
        WP: 'White pine', WS: 'White spruce', YB: 'Yellow birch'
    };

    // Softwood codes; anything else is treated as hardwood for cord conversion
    const SOFTWOOD = new Set([
        'AP', 'BF', 'BS', 'DF', 'DP', 'DS', 'EC', 'EH', 'EL', 'FD', 'FS', 'JF',
        'JL', 'JP', 'LP', 'NS', 'OS', 'PI', 'PS', 'RP', 'RS', 'SF', 'SP', 'SW',
        'TL', 'WC', 'WP', 'WS'
    ]);

    function speciesName(code) {
        if (!code) return 'Unspecified';
        return SPECIES[code] || code;
    }

    function speciesGroup(code) {
        return SOFTWOOD.has(code) ? 'softwood' : 'hardwood';
    }

    return {
        URLS, HA_TO_ACRES, CORD_STACKED_M3, EXPANSION, CORDS_PER_SOLID_M3,
        EDGE_BUFFER_M, STANDS_MIN_ZOOM, SPECIES, speciesName, speciesGroup
    };
})();
