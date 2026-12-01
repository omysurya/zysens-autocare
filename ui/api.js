export const invoke = (cmd, args) => {
  const fn = window.__TAURI__?.core?.invoke || window.__TAURI_INTERNALS__?.invoke;
  if (!fn) {
    console.warn(`[Tauri] invoke not available for ${cmd}`, args);
    throw new Error(`Tauri invoke not available for ${cmd}`);
  }
  return fn(cmd, args);
};

export const saveDialog = async (options) => {
  if (window.__TAURI__?.dialog?.save) {
    return await window.__TAURI__.dialog.save(options);
  }
  return await invoke("plugin:dialog|save", options);
};

export const setWindowTitle = async (title) => {
  document.title = title;
  try {
    if (window.__TAURI__?.window?.getCurrentWindow) {
      await window.__TAURI__.window.getCurrentWindow().setTitle(title);
    } else {
      await invoke("plugin:window|set_title", { value: title });
    }
  } catch {
    // browser preview fallback
  }
};

export const setLanguage = (lang) => invoke("set_language", { lang });
export const connect = (config, protocol) =>
  invoke("connect", { config, protocol: protocol && protocol !== "0" ? protocol : null });
export const disconnect = () => invoke("disconnect");
export const connectionInfo = () => invoke("connection_info");
export const readPids = (pids) => invoke("read_pids", { pids });
export const readDtcs = () => invoke("read_dtcs");
export const readMode06 = () => invoke("read_mode06");
export const readFreezeFrame = () => invoke("read_freeze_frame");
export const clearDtcs = () => invoke("clear_dtcs");
export const scanBle = (timeoutMs) => invoke("scan_ble", { timeoutMs });
export const listSerialPorts = () => invoke("list_serial_ports");
export const detectSerialAdapters = () => invoke("detect_serial_adapters");
export const refreshEcu = () => invoke("refresh_ecu");
export const exportReport = (path, format, payload) => invoke("export_report", { path, format, payload });
