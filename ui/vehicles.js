/// Common engine codes for the models in this catalog. The user can always
/// override the suggestion in the UI — OBD-II itself does not expose an
/// engine-code PID.
const ENGINE_BY_MODEL = {
    "Toyota|Vios": "1NZ-FE",
    "Toyota|Yaris": "1NZ-FE",
    "Toyota|Corolla": "1ZR-FE",
    "Toyota|Corolla Cross": "2ZR-FBE",
    "Toyota|Camry": "2AZ-FE",
    "Toyota|Avanza": "3SZ-VE",
    "Toyota|Xenia": "3SZ-VE",
    "Toyota|Innova": "2KD-FTV",
    "Toyota|Fortuner": "2KD-FTV",
    "Toyota|Hilux": "2KD-FTV",
    "Toyota|Rush": "3SZ-VE",
    "Toyota|Prius": "1NZ-FXE",
    "Honda|Civic": "R18A1",
    "Honda|Jazz": "L13A",
    "Honda|City": "L15A",
    "Honda|Accord": "K24Z2",
    "Honda|CR-V": "R20A1",
    "Honda|HR-V": "L15B",
    "Suzuki|Swift": "M13A",
    "Suzuki|Ertiga": "K15B",
    "Suzuki|Vitara": "M16A",
    "Mitsubishi|Xpander": "4A91",
    "Mitsubishi|Outlander": "4J11",
    "Hyundai|Avante": "G4ED",
    "Hyundai|Tucson": "G4GC",
    "Kia|Rio": "G4ED",
    "Nissan|X-Trail": "QR20DE",
    "Mazda|Mazda3": "ZL-VE",
    "Ford|Ranger": "WLAA",
    "Isuzu|D-Max": "4JB1T",
};
export function suggestEngine(brand, model) {
    return ENGINE_BY_MODEL[`${brand}|${model}`] ?? "";
}
export const VEHICLE_YEARS = Array.from({ length: 31 }, (_, index) => 1996 + index);
export const BRANDS = [
    { name: "Toyota", models: ["Vios", "Yaris", "Corolla", "Camry", "Avanza", "Innova", "Fortuner", "Rush", "Hilux", "Land Cruiser", "Alphard", "Harrier", "Prius", "Raize", "Corolla Cross", "Other"] },
    { name: "Honda", models: ["Civic", "Jazz", "City", "Accord", "CR-V", "HR-V", "BR-V", "Amaze", "Mobilio", "Odyssey", "Pilot", "e", "Other"] },
    { name: "Suzuki", models: ["Swift", "Dzire", "Baleno", "Vitara", "Jimny", "Ertiga", "XL7", "S-Cross", "Ciaz", "Alto", "Wagon R", "Other"] },
    { name: "Daihatsu", models: ["Ayla", "Avanza", "Xenia", "Terios", "Sirion", "Charade", "Mira", "Rocky", "Other"] },
    { name: "Mitsubishi", models: ["Xpander", "Outlander", "Pajero", "Triton", "Colt", "Lancer", "Mirage", "Attrage", "ASX", "Other"] },
    { name: "Hyundai", models: ["Avante", "Elantra", "Sonata", "Tucson", "Santa Fe", "Creta", "Venue", "Accent", "Ioniq", "Staria", "Other"] },
    { name: "Kia", models: ["Rio", "Cerato", "Forte", "Sportage", "Sorento", "Carnival", "Picanto", "Stonic", "Telluride", "EV6", "Other"] },
    { name: "Nissan", models: ["X-Trail", "Navara", "Patrol", "Sentra", "Altima", "Rogue", "Juke", "March", "Grand Livina", "Leaf", "Other"] },
    { name: "Mazda", models: ["Mazda2", "Mazda3", "Mazda6", "CX-3", "CX-5", "CX-9", "BT-50", "MX-5", "Other"] },
    { name: "Ford", models: ["Fiesta", "Focus", "Ranger", "Everest", "Escape", "Explorer", "Mustang", "Transit", "Other"] },
    { name: "Chevrolet", models: ["Spark", "Aveo", "Cruze", "Malibu", "Colorado", "Tahoe", "Silverado", "Orlando", "Other"] },
    { name: "BMW", models: ["1 Series", "3 Series", "5 Series", "7 Series", "X1", "X3", "X5", "X7", "i3", "Other"] },
    { name: "Mercedes-Benz", models: ["A-Class", "C-Class", "E-Class", "S-Class", "GLC", "GLE", "GLS", "Vito", "Other"] },
    { name: "Audi", models: ["A1", "A3", "A4", "A6", "Q3", "Q5", "Q7", "e-tron", "Other"] },
    { name: "Volkswagen", models: ["Polo", "Golf", "Jetta", "Passat", "Tiguan", "Touareg", "ID.4", "Amarok", "Other"] },
    { name: "Skoda", models: ["Fabia", "Octavia", "Superb", "Kariaq", "Koshak", "Other"] },
    { name: "Peugeot", models: ["208", "308", "408", "508", "2008", "3008", "5008", "Other"] },
    { name: "Renault", models: ["Clio", "Duster", "Captur", "Megane", "Talisman", "Koleos", "Other"] },
    { name: "Citroen", models: ["C3", "C4", "C5", "C3 Aircross", "Jumpy", "Other"] },
    { name: "Fiat", models: ["500", "Punto", "Linea", "Doblo", "Strada", "Other"] },
    { name: "Jeep", models: ["Wrangler", "Cherokee", "Grand Cherokee", "Compass", "Renegade", "Other"] },
    { name: "Dodge", models: ["Caliber", "Journey", "Charger", "Challenger", "Ram", "Other"] },
    { name: "Chrysler", models: ["300C", "PT Cruiser", "Voyager", "Pacifica", "Other"] },
    { name: "Cadillac", models: ["ATS", "CTS", "Escalade", "XT5", "Other"] },
    { name: "Buick", models: ["Excelle", "Verano", "Enclave", "Regal", "Other"] },
    { name: "Volvo", models: ["V40", "S60", "S90", "XC40", "XC60", "XC90", "Other"] },
    { name: "Subaru", models: ["Impreza", "Forester", "Outback", "Legacy", "XV", "BRZ", "Other"] },
    { name: "Lexus", models: ["IS", "ES", "GS", "LS", "NX", "RX", "UX", "LX", "Other"] },
    { name: "Infiniti", models: ["G", "Q50", "Q60", "QX50", "QX80", "Other"] },
    { name: "Isuzu", models: ["D-Max", "MU-X", "Elf", "Trooper", "Other"] },
    { name: "Tesla", models: ["Model 3", "Model Y", "Model S", "Model X", "Cybertruck", "Other"] },
    { name: "BYD", models: ["Atto 3", "Dolphin", "Seal", "Song", "Han", "Tang", "Other"] },
    { name: "Chery", models: ["Tiggo", "Arrizo", "EQQ", "Omoda", "Other"] },
    { name: "Geely", models: ["Emgrand", "Coolray", "Atlas", "Azkarra", "Other"] },
    { name: "Great Wall", models: ["Haval", "Wingle", "Pao", "Other"] },
    { name: "Proton", models: ["Exora", "Preve", "Perdana", "Saga", "Persona", "X70", "Other"] },
    { name: "Perodua", models: ["Axia", "Bezza", "Myvi", "Alza", "Daihatsu", "Other"] },
    { name: "Tata", models: ["Nano", "Indica", "Bolt", "Nexon", "Harrier", "Other"] },
    { name: "Mahindra", models: ["Bolero", "Scorpio", "XUV500", "Thar", "Other"] },
    { name: "Mini", models: ["Cooper", "Countryman", "Clubman", "Other"] },
    { name: "Jaguar", models: ["XE", "XF", "F-Pace", "E-Pace", "Other"] },
    { name: "Land Rover", models: ["Defender", "Discovery", "Range Rover", "Evoque", "Other"] },
    { name: "Porsche", models: ["911", "Cayenne", "Macan", "Panamera", "Taycan", "Other"] },
    { name: "Lainnya / Other", models: ["Custom", "Unknown", "Other"] },
];
const WMI = {
    JT: "Toyota",
    JTD: "Toyota",
    JHM: "Honda",
    "1HG": "Honda",
    "2HG": "Honda",
    JM1: "Mazda",
    "1N4": "Nissan",
    JN1: "Nissan",
    KMH: "Hyundai",
    KIA: "Kia",
    KNA: "Kia",
    KND: "Kia",
    WVW: "Volkswagen",
    WAU: "Audi",
    WBA: "BMW",
    WBS: "BMW",
    WDB: "Mercedes-Benz",
    WDC: "Mercedes-Benz",
    LFV: "Volkswagen",
    LSV: "Volkswagen",
    LS5: "Chery",
    LZW: "SAIC-GM",
    MA3: "Suzuki",
    JA3: "Mitsubishi",
    "1M8": "Mitsubishi",
    JF1: "Subaru",
    "1G1": "Chevrolet",
    "1G2": "Chevrolet",
    "3FA": "Ford",
    "1FA": "Ford",
    "1C4": "Chrysler",
    "1C6": "Ram",
    "1J4": "Jeep",
    YV1: "Volvo",
    VF1: "Renault",
    VF3: "Peugeot",
    ZFA: "Fiat",
    TMB: "Skoda",
    "5YJ": "Tesla",
    LGX: "BYD",
    LVR: "Geely",
};
const YEAR_CODE = {
    Y: 2000,
    "1": 2001,
    "2": 2002,
    "3": 2003,
    "4": 2004,
    "5": 2005,
    "6": 2006,
    "7": 2007,
    "8": 2008,
    "9": 2009,
    A: 2010,
    B: 2011,
    C: 2012,
    D: 2013,
    E: 2014,
    F: 2015,
    G: 2016,
    H: 2017,
    J: 2018,
    K: 2019,
    L: 2020,
    M: 2021,
    N: 2022,
    P: 2023,
    R: 2024,
    S: 2025,
    T: 2026,
    V: 2027,
    W: 2028,
    X: 2029,
    Y2: 2030,
};
export function decodeVin(vin) {
    const clean = vin.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (clean.length !== 17) {
        return null;
    }
    const brand = WMI[clean.slice(0, 3)] ?? WMI[clean.slice(0, 2)] ?? null;
    const code = clean[9];
    const year = YEAR_CODE[code] ?? (code === "Y" ? 2000 : null);
    return {
        brand,
        year: year ?? null,
        valid: /^[A-HJ-NPR-Z0-9]{17}$/.test(clean),
    };
}

const CALIBRATION_CATALOG = {
    "89663-0D010": {
        partNumber: "89663-0D010",
        brand: "Toyota / Denso",
        model: "Vios / Yaris / Corolla",
        component: "Engine Control Module (ECM / ECU Calibration ID)",
        hardware: "Denso Electronic Control Unit",
    },
};

export function describeCalibration(calId) {
    if (!calId) {
        return null;
    }
    const clean = calId.trim().toUpperCase();
    return CALIBRATION_CATALOG[clean] ?? {
        partNumber: clean,
        brand: "OEM Standard",
        model: "Automotive ECU",
        component: "Calibration ID / ECU Part Number (Mode 09)",
        hardware: "Electronic Control Unit",
    };
}
