export const MAPBOX_TOKEN = 'pk.eyJ1IjoiZ3JvdW5kc3dlbGwxMCIsImEiOiJjbW9mdnNuZjIwcmp5MnBwdTVreDB6dWRoIn0.7dNmp1ktQFsxbXGe_QcwGQ';
export const MAPBOX_DARK_STYLE = 'mapbox://styles/mapbox/dark-v11';

// Zones verified against the official NWS API (api.weather.gov) — marine
// zones cover Groundswell's beaches' offshore/coastal waters; NYZ land zones
// cover the beach towns and trail counties themselves, so both marine
// hazards (rip currents, marine warnings) and land/coastal hazards (heat,
// flood, winter storm, etc. affecting trails and beach towns) are captured.
//   Marine (ANZ) — Long Island coastal waters:
//     ANZ335, ANZ338, ANZ331, ANZ332, ANZ340, ANZ350, ANZ353, ANZ355
//   Land (NYZ) — confirmed via the current NWS OKX Zone Forecast Product:
//     NYZ176 Northern Queens,  NYZ178 Southern Queens
//     NYZ177 Northern Nassau,  NYZ179 Southern Nassau
//     NYZ078 Northwest Suffolk, NYZ079 Northeast Suffolk
//     NYZ080 Southwest Suffolk, NYZ081 Southeast Suffolk
export const NOAA_ZONE_ALERTS = 'https://api.weather.gov/alerts/active?zone=ANZ335,ANZ338,ANZ331,ANZ332,ANZ340,ANZ350,ANZ353,ANZ355,NYZ176,NYZ177,NYZ178,NYZ179,NYZ078,NYZ079,NYZ080,NYZ081';

export const OPEN_METEO_BASE = 'https://api.open-meteo.com/v1/forecast';

export const ALERT_REFRESH_MS = 30 * 60 * 1000;
export const WEATHER_REFRESH_MS = 30 * 60 * 1000;
export const BUOY_REFRESH_MS = 30 * 60 * 1000;

export const NOAA_BUOY_44025 = 'https://www.ndbc.noaa.gov/data/realtime2/44025.txt';

export const NWS_OKX_SURF_ZONE_FORECAST = 'https://tgftp.nws.noaa.gov/data/raw/fz/fzus51.kokx.srf.okx.txt';
