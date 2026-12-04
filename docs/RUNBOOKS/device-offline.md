# Runbook: Biometric / Face Device Offline
1. Check `access_devices.last_heartbeat_at` and bridge agent status (`packages/device-bridge`).
2. Switch reception to Kiosk Mode or Mobile Staff Offline Check-in Queue so members are not blocked at the door.
3. Verify local LAN power/IP and webhook/ADMS endpoint connectivity; replay buffered device logs once online.

