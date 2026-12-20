use tauri_plugin_opener::OpenerExt;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let target_url = option_env!("FITBOAT_APP_URL")
                .unwrap_or("https://pluse-fit-gym-sass.vercel.app")
                .parse()
                .expect("Invalid FITBOAT_APP_URL");

            let app_handle = app.handle().clone();
            tauri::WebviewWindowBuilder::new(
                app,
                "main",
                tauri::WebviewUrl::External(target_url),
            )
            .title("FitBoat — Gym Management")
            .inner_size(1360.0, 860.0)
            .min_inner_size(1024.0, 680.0)
            .resizable(true)
            .maximizable(true)
            .minimizable(true)
            .on_navigation(move |url| {
                let host = url.host_str().unwrap_or("");
                let scheme = url.scheme();
                let is_external_whatsapp = host.contains("wa.me")
                    || host.contains("whatsapp.com")
                    || scheme == "whatsapp"
                    || scheme == "mailto"
                    || scheme == "tel";
                if is_external_whatsapp {
                    let _ = app_handle
                        .opener()
                        .open_url(url.as_str(), None::<&str>);
                    return false;
                }
                true
            })
            .build()?;

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running FitBoat desktop application");
}
