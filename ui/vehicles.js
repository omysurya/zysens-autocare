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
const MAX_YEAR = new Date().getFullYear() + 1;
export const VEHICLE_YEARS = Array.from({ length: MAX_YEAR - 1996 + 1 }, (_, index) => 1996 + index);
export const BRANDS = [
    { name: "Audi", models: ["A1", "A3", "A4", "A6", "e-tron", "Q3", "Q5", "Q7", "Other"] },
    { name: "BMW", models: ["1 Series", "3 Series", "5 Series", "7 Series", "i3", "X1", "X3", "X5", "X7", "Other"] },
    { name: "Buick", models: ["Enclave", "Excelle", "Regal", "Verano", "Other"] },
    { name: "BYD", models: ["Atto 3", "Dolphin", "Han", "Seal", "Song", "Tang", "Other"] },
    { name: "Cadillac", models: ["ATS", "CTS", "Escalade", "XT5", "Other"] },
    { name: "Chery", models: ["Arrizo", "EQQ", "Omoda", "Tiggo", "Other"] },
    { name: "Chevrolet", models: ["Aveo", "Colorado", "Cruze", "Malibu", "Orlando", "Silverado", "Spark", "Tahoe", "Other"] },
    { name: "Chrysler", models: ["300C", "Pacifica", "PT Cruiser", "Voyager", "Other"] },
    { name: "Citroen", models: ["C3", "C3 Aircross", "C4", "C5", "Jumpy", "Other"] },
    { name: "Daihatsu", models: ["Avanza", "Ayla", "Charade", "Mira", "Rocky", "Sirion", "Terios", "Xenia", "Other"] },
    { name: "Dodge", models: ["Caliber", "Challenger", "Charger", "Journey", "Ram", "Other"] },
    { name: "Fiat", models: ["500", "Doblo", "Linea", "Punto", "Strada", "Other"] },
    { name: "Ford", models: ["Escape", "Everest", "Explorer", "Fiesta", "Focus", "Mustang", "Ranger", "Transit", "Other"] },
    { name: "Geely", models: ["Atlas", "Azkarra", "Coolray", "Emgrand", "Other"] },
    { name: "Great Wall", models: ["Haval", "Pao", "Wingle", "Other"] },
    { name: "Honda", models: ["Accord", "Amaze", "BR-V", "City", "Civic", "CR-V", "e", "HR-V", "Jazz", "Mobilio", "Odyssey", "Pilot", "Other"] },
    { name: "Hyundai", models: ["Accent", "Avante", "Creta", "Elantra", "Ioniq", "Santa Fe", "Sonata", "Staria", "Tucson", "Venue", "Other"] },
    { name: "Infiniti", models: ["G", "Q50", "Q60", "QX50", "QX80", "Other"] },
    { name: "Isuzu", models: ["D-Max", "Elf", "MU-X", "Trooper", "Other"] },
    { name: "Jaguar", models: ["E-Pace", "F-Pace", "XE", "XF", "Other"] },
    { name: "Jeep", models: ["Cherokee", "Compass", "Grand Cherokee", "Renegade", "Wrangler", "Other"] },
    { name: "Kia", models: ["Carnival", "Cerato", "EV6", "Forte", "Picanto", "Rio", "Sorento", "Sportage", "Stonic", "Telluride", "Other"] },
    { name: "Land Rover", models: ["Defender", "Discovery", "Evoque", "Range Rover", "Other"] },
    { name: "Lexus", models: ["ES", "GS", "IS", "LS", "LX", "NX", "RX", "UX", "Other"] },
    { name: "Mahindra", models: ["Bolero", "Scorpio", "Thar", "XUV500", "Other"] },
    { name: "Mazda", models: ["BT-50", "CX-3", "CX-5", "CX-9", "Mazda2", "Mazda3", "Mazda6", "MX-5", "Other"] },
    { name: "Mercedes-Benz", models: ["A-Class", "C-Class", "E-Class", "GLC", "GLE", "GLS", "S-Class", "Vito", "Other"] },
    { name: "Mini", models: ["Clubman", "Cooper", "Countryman", "Other"] },
    { name: "Mitsubishi", models: ["ASX", "Attrage", "Colt", "Lancer", "Mirage", "Outlander", "Pajero", "Triton", "Xpander", "Other"] },
    { name: "Nissan", models: ["Altima", "Grand Livina", "Juke", "Leaf", "March", "Navara", "Patrol", "Rogue", "Sentra", "X-Trail", "Other"] },
    { name: "Perodua", models: ["Alza", "Axia", "Bezza", "Myvi", "Other"] },
    { name: "Peugeot", models: ["208", "308", "408", "508", "2008", "3008", "5008", "Other"] },
    { name: "Porsche", models: ["911", "Cayenne", "Macan", "Panamera", "Taycan", "Other"] },
    { name: "Proton", models: ["Exora", "Perdana", "Persona", "Preve", "Saga", "X70", "Other"] },
    { name: "Renault", models: ["Captur", "Clio", "Duster", "Koleos", "Megane", "Talisman", "Other"] },
    { name: "Skoda", models: ["Fabia", "Kariaq", "Koshak", "Octavia", "Superb", "Other"] },
    { name: "Subaru", models: ["BRZ", "Forester", "Impreza", "Legacy", "Outback", "XV", "Other"] },
    { name: "Suzuki", models: ["Alto", "Baleno", "Ciaz", "Dzire", "Ertiga", "Jimny", "S-Cross", "Swift", "Vitara", "Wagon R", "XL7", "Other"] },
    { name: "Tata", models: ["Bolt", "Harrier", "Indica", "Nano", "Nexon", "Other"] },
    { name: "Tesla", models: ["Cybertruck", "Model 3", "Model S", "Model X", "Model Y", "Other"] },
    { name: "Toyota", models: ["Alphard", "Avanza", "Camry", "Corolla", "Corolla Cross", "Fortuner", "Harrier", "Hilux", "Innova", "Land Cruiser", "Prius", "Raize", "Rush", "Vios", "Yaris", "Other"] },
    { name: "Volkswagen", models: ["Amarok", "Golf", "ID.4", "Jetta", "Passat", "Polo", "Tiguan", "Touareg", "Other"] },
    { name: "Volvo", models: ["S60", "S90", "V40", "XC40", "XC60", "XC90", "Other"] },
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
    MA3: "Suzuki",
    JA3: "Mitsubishi",
    "1M8": "Mitsubishi",
    JF1: "Subaru",
    "1G1": "Chevrolet",
    "1G2": "Chevrolet",
    "3FA": "Ford",
    "1FA": "Ford",
    "1C4": "Chrysler",
    "1C6": "Dodge",
    "1J4": "Jeep",
    YV1: "Volvo",
    VF1: "Renault",
    VF3: "Peugeot",
    ZFA: "Fiat",
    TMB: "Skoda",
    "5YJ": "Tesla",
    LGX: "BYD",
    LVR: "Geely",
    MHF: "Toyota",
    MHK: "Daihatsu",
    MMB: "Mitsubishi",
    MMC: "Mitsubishi",
    MRH: "Honda",
    MR0: "Toyota",
    MNT: "Nissan",
    MHY: "Suzuki",
    MM8: "Mazda",
};
const YEAR_LETTERS = "ABCDEFGHJKLMNPRSTVWXY";
function decodeYear(code) {
    if (/[1-9]/.test(code)) {
        return 2000 + Number(code);
    }
    const index = YEAR_LETTERS.indexOf(code);
    if (index < 0) {
        return null;
    }
    // 30-year cycle: pick the latest year that is not in the far future.
    const year = 2010 + index;
    return year > MAX_YEAR ? year - 30 : year;
}
export function decodeVin(vin) {
    const clean = vin.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (clean.length !== 17) {
        return null;
    }
    const brand = WMI[clean.slice(0, 3)] ?? WMI[clean.slice(0, 2)] ?? null;
    const code = clean[9];
    const year = decodeYear(code);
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
