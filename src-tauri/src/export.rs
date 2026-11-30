//! Export ECU report as plain text, CSV, or a real XLSX workbook.

use rust_xlsxwriter::Workbook;
use serde::Deserialize;
use tauri::State;

use crate::i18n::tr;
use crate::state::AppState;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportRow {
    pub key: String,
    pub value: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportPayload {
    pub title: String,
    pub vehicle: Vec<ExportRow>,
    pub ecu: Vec<ExportRow>,
    pub pids: Vec<ExportRow>,
    pub dtcs: Vec<ExportRow>,
    #[serde(default)]
    pub sensors: Vec<ExportRow>,
    #[serde(default)]
    pub analysis: Vec<ExportRow>,
    #[serde(default)]
    pub mode06: Vec<ExportRow>,
    #[serde(default)]
    pub freeze: Vec<ExportRow>,
    pub generated_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ExportFormat {
    Txt,
    Csv,
    Xlsx,
}

#[tauri::command(async)]
pub fn export_report(
    state: State<'_, AppState>,
    path: String,
    format: ExportFormat,
    payload: ExportPayload,
) -> Result<(), String> {
    write_report(&path, format, payload, &state.lang())
}

fn write_report(
    path: &str,
    format: ExportFormat,
    payload: ExportPayload,
    lang: &str,
) -> Result<(), String> {
    let io_error = |error: std::io::Error| tr(lang, "export_io", &[("detail", error.to_string())]);
    match format {
        ExportFormat::Txt => std::fs::write(path, text(&payload)).map_err(io_error),
        ExportFormat::Csv => std::fs::write(path, csv(&payload)).map_err(io_error),
        ExportFormat::Xlsx => xlsx(path, &payload)
            .map_err(|error| tr(lang, "export_xlsx", &[("detail", error.to_string())])),
    }
}

fn text(payload: &ExportPayload) -> String {
    let mut out = format!("{}\nGenerated: {}\n", payload.title, payload.generated_at);
    section(&mut out, "VEHICLE", &payload.vehicle);
    section(&mut out, "ECU", &payload.ecu);
    section(&mut out, "PIDS", &payload.pids);
    section(&mut out, "DTC", &payload.dtcs);
    section(&mut out, "SENSORS", &payload.sensors);
    section(&mut out, "ANALYSIS", &payload.analysis);
    section(&mut out, "MODE06", &payload.mode06);
    section(&mut out, "FREEZE FRAME", &payload.freeze);
    out
}

fn section(out: &mut String, name: &str, rows: &[ExportRow]) {
    out.push_str("\n== ");
    out.push_str(name);
    out.push_str(" ==\n");
    for row in rows {
        out.push_str(&row.key);
        out.push_str(": ");
        out.push_str(&row.value);
        out.push('\n');
    }
}

fn csv(payload: &ExportPayload) -> String {
    let mut out = String::from("Section,Key,Value\n");
    write_csv(&mut out, "Report", "Title", &payload.title);
    write_csv(&mut out, "Report", "Generated", &payload.generated_at);
    for (name, rows) in [
        ("Vehicle", &payload.vehicle),
        ("ECU", &payload.ecu),
        ("PIDs", &payload.pids),
        ("DTCs", &payload.dtcs),
        ("Sensors", &payload.sensors),
        ("Analysis", &payload.analysis),
        ("Mode06", &payload.mode06),
        ("Freeze", &payload.freeze),
    ] {
        for row in rows {
            write_csv(&mut out, name, &row.key, &row.value);
        }
    }
    out
}

fn write_csv(out: &mut String, section: &str, key: &str, value: &str) {
    out.push_str(&cell(section));
    out.push(',');
    out.push_str(&cell(key));
    out.push(',');
    out.push_str(&cell(value));
    out.push('\n');
}

fn cell(value: &str) -> String {
    if value.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value.to_string()
    }
}

fn xlsx(path: &str, payload: &ExportPayload) -> Result<(), String> {
    let mut workbook = Workbook::new();
    add_sheet(&mut workbook, "Vehicle", &payload.vehicle).map_err(|err| err.to_string())?;
    add_sheet(&mut workbook, "ECU", &payload.ecu).map_err(|err| err.to_string())?;
    add_sheet(&mut workbook, "PIDs", &payload.pids).map_err(|err| err.to_string())?;
    add_sheet(&mut workbook, "DTCs", &payload.dtcs).map_err(|err| err.to_string())?;
    add_sheet(&mut workbook, "Sensors", &payload.sensors).map_err(|err| err.to_string())?;
    add_sheet(&mut workbook, "Analysis", &payload.analysis).map_err(|err| err.to_string())?;
    add_sheet(&mut workbook, "Mode06", &payload.mode06).map_err(|err| err.to_string())?;
    add_sheet(&mut workbook, "Freeze", &payload.freeze).map_err(|err| err.to_string())?;
    workbook.save(path).map_err(|err| err.to_string())
}

fn add_sheet(
    workbook: &mut Workbook,
    name: &str,
    rows: &[ExportRow],
) -> Result<(), rust_xlsxwriter::XlsxError> {
    let sheet = workbook.add_worksheet();
    sheet.set_name(name)?;
    sheet.set_column_width(0, 30)?;
    sheet.set_column_width(1, 90)?;
    sheet.write_string(0, 0, "Key")?;
    sheet.write_string(0, 1, "Value")?;
    for (index, row) in rows.iter().enumerate() {
        sheet.write_string((index + 1) as u32, 0, &row.key)?;
        sheet.write_string((index + 1) as u32, 1, &row.value)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> ExportPayload {
        ExportPayload {
            title: "ZySens Autocare".into(),
            vehicle: vec![ExportRow {
                key: "VIN".into(),
                value: "MR0B1R72523456789".into(),
            }],
            ecu: vec![ExportRow {
                key: "Protocol".into(),
                value: "ISO 15765-4 CAN".into(),
            }],
            pids: vec![ExportRow {
                key: "0C RPM".into(),
                value: "1726 rpm".into(),
            }],
            dtcs: vec![ExportRow {
                key: "Stored".into(),
                value: "P0133".into(),
            }],
            sensors: vec![ExportRow {
                key: "05 Coolant".into(),
                value: "90 C".into(),
            }],
            analysis: vec![ExportRow {
                key: "Coolant".into(),
                value: "OK".into(),
            }],
            mode06: vec![ExportRow {
                key: "TID 01".into(),
                value: "81 00 00".into(),
            }],
            freeze: vec![ExportRow {
                key: "05 Coolant".into(),
                value: "88 C".into(),
            }],
            generated_at: "2026-11-29T00:00:00Z".into(),
        }
    }

    #[test]
    fn writes_all_formats() {
        let directory = std::env::temp_dir();

        let txt_path = directory.join("zysens-report-test.txt");
        write_report(
            &txt_path.to_string_lossy(),
            ExportFormat::Txt,
            sample(),
            "id",
        )
        .unwrap();
        let txt = std::fs::read_to_string(&txt_path).unwrap();
        assert!(txt.contains("P0133"));
        assert!(txt.contains("VEHICLE"));
        assert!(txt.contains("FREEZE FRAME"));

        let csv_path = directory.join("zysens-report-test.csv");
        write_report(
            &csv_path.to_string_lossy(),
            ExportFormat::Csv,
            sample(),
            "en",
        )
        .unwrap();
        let csv = std::fs::read_to_string(&csv_path).unwrap();
        assert!(csv.starts_with("Section,Key,Value"));

        let xlsx_path = directory.join("zysens-report-test.xlsx");
        write_report(
            &xlsx_path.to_string_lossy(),
            ExportFormat::Xlsx,
            sample(),
            "id",
        )
        .unwrap();
        let bytes = std::fs::read(&xlsx_path).unwrap();
        assert_eq!(&bytes[..2], b"PK");

        for path in [txt_path, csv_path, xlsx_path] {
            let _ = std::fs::remove_file(path);
        }
    }
}
