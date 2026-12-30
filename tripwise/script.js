/* TripWise - vanilla JavaScript single-page travel planner */
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const STORAGE_KEY = "tripwise-data-v1";
const state = {
  view: "dashboard", destination: null, weather: null, forecast: null,
  activities: [], trips: [], activeTripId: null, searchTimer: null,
  searchController: null, theme: localStorage.getItem("tripwise-theme") || "light"
};

function safeLoad() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    state.trips = Array.isArray(saved.trips) ? saved.trips : [];
    state.activities = Array.isArray(saved.activities) ? saved.activities : [];
    state.activeTripId = saved.activeTripId || null;
  } catch (error) {
    state.trips = []; state.activities = []; state.activeTripId = null;
    localStorage.removeItem(STORAGE_KEY);
    showToast("Saved data was invalid, so a fresh workspace was started.");
  }
}
function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    trips: state.trips, activities: state.activities, activeTripId: state.activeTripId
  }));
  updateQuickStats(); $("#savedCount").textContent = state.trips.length;
}
function showToast(message) {
  const toast = $("#toast"); toast.textContent = message; toast.classList.add("show");
  clearTimeout(showToast.timer); showToast.timer = setTimeout(() => toast.classList.remove("show"), 2600);
}
function setTheme(theme) {
  state.theme = theme; document.body.classList.toggle("dark", theme === "dark");
  localStorage.setItem("tripwise-theme", theme);
}
function navigate(view) {
  state.view = view;
  $$(".view").forEach(el => el.classList.add("hidden"));
  $(`#${view}View`)?.classList.remove("hidden");
  $$(".nav-item[data-view]").forEach(btn => btn.classList.toggle("active", btn.dataset.view === view));
  if (view === "itinerary") renderItinerary();
  if (view === "saved") renderSavedTrips();
}
function weatherInfo(code) {
  if (code === 0) return ["Clear sky", "☀"];
  if ([1,2,3].includes(code)) return ["Partly cloudy", "⛅"];
  if ([45,48].includes(code)) return ["Foggy", "☁"];
  if ([51,53,55,56,57].includes(code)) return ["Drizzle", "🌦"];
  if ([61,63,65,66,67,80,81,82].includes(code)) return ["Rain", "🌧"];
  if ([71,73,75,77,85,86].includes(code)) return ["Snow", "❄"];
  if ([95,96,99].includes(code)) return ["Thunderstorm", "⛈"];
  return ["Cloudy", "☁"];
}
function dateLabel(date) { return new Date(`${date}T12:00:00`).toLocaleDateString(undefined,{weekday:"short",month:"short",day:"numeric"}); }
function formatMoney(amount, currency="INR") {
  try { return new Intl.NumberFormat("en-IN",{style:"currency",currency,maximumFractionDigits:2}).format(amount); }
  catch { return `${currency} ${Number(amount).toFixed(2)}`; }
}
async function searchCities(query) {
  const box = $("#searchResults");
  if (query.trim().length < 2) { box.classList.add("hidden"); return; }
  if (state.searchController) state.searchController.abort();
  state.searchController = new AbortController();
  box.innerHTML = '<div class="search-message">Searching destinations...</div>'; box.classList.remove("hidden");
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=8&language=en&format=json`;
    const response = await fetch(url,{signal:state.searchController.signal});
    if (!response.ok) throw new Error("Search service unavailable");
    const data = await response.json();
    if (!data.results?.length) { box.innerHTML = '<div class="search-message">No destinations found. Try another city name.</div>'; return; }
    box.innerHTML = data.results.map((city,i) => `<div class="search-result" data-index="${i}"><div><strong>${escapeHtml(city.name)}${city.admin1 ? `, ${escapeHtml(city.admin1)}` : ""}</strong><small>${escapeHtml(city.country || "")} · ${city.timezone || "Timezone unavailable"}</small></div><span>→</span></div>`).join("");
    box._results = data.results;
  } catch (error) {
    if (error.name !== "AbortError") box.innerHTML = '<div class="search-message">Could not search right now. Please try again.</div>';
  }
}
function escapeHtml(value="") {
  return String(value).replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
}
async function selectDestination(city) {
  state.destination = city; state.weather = null; state.forecast = null;
  $("#searchResults").classList.add("hidden"); $("#searchInput").value = `${city.name}, ${city.country || ""}`;
  $("#destinationEmpty").classList.add("hidden"); $("#destinationDashboard").classList.remove("hidden");
  $("#destinationTitle").textContent = `${city.name}, ${city.country || "Destination"}`;
  $("#weatherCity").textContent = city.name; $("#weatherCondition").textContent = "Loading weather...";
  $("#temperature").textContent = "--°"; $("#detailPlace").textContent = city.name;
  $("#detailCountry").textContent = [city.country,city.admin1].filter(Boolean).join(" · ") || "—";
  $("#detailTimezone").textContent = city.timezone || "—";
  $("#detailCoords").textContent = `${city.latitude.toFixed(2)}, ${city.longitude.toFixed(2)}`;
  $("#detailPopulation").textContent = city.population ? Number(city.population).toLocaleString() : "Not available";
  $("#localTime").textContent = city.timezone ? `Local time · ${new Intl.DateTimeFormat("en",{timeZone:city.timezone,hour:"2-digit",minute:"2-digit",weekday:"short"}).format(new Date())}` : "Local time unavailable";
  $("#forecastGrid").innerHTML = '<div class="search-message">Loading forecast...</div>';
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${city.latitude}&longitude=${city.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m&hourly=precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max&timezone=auto&forecast_days=7`;
    const response = await fetch(url); if (!response.ok) throw new Error("Weather service unavailable");
    const data = await response.json(); state.weather = data.current; state.forecast = data.daily;
    const [condition,emoji] = weatherInfo(data.current.weather_code);
    $("#temperature").textContent = `${Math.round(data.current.temperature_2m)}°`;
    $("#feelsLike").textContent = `${Math.round(data.current.apparent_temperature)}°`;
    $("#weatherCondition").textContent = condition; $("#weatherEmoji").textContent = emoji;
    $("#wind").textContent = `${Math.round(data.current.wind_speed_10m)} km/h`;
    $("#humidity").textContent = `${data.current.relative_humidity_2m}%`;
    $("#rain").textContent = `${data.daily.precipitation_probability_max?.[0] ?? 0}%`;
    $("#weatherDate").textContent = new Date().toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric"});
    const sunrise = data.daily.sunrise?.[0]?.slice(11,16) || "—", sunset = data.daily.sunset?.[0]?.slice(11,16) || "—";
    $("#sunTimes").textContent = `${sunrise} / ${sunset}`;
    $("#forecastGrid").innerHTML = data.daily.time.map((date,i) => {
      const [label,icon] = weatherInfo(data.daily.weather_code[i]);
      return `<article class="forecast-card"><div class="day">${new Date(`${date}T12:00:00`).toLocaleDateString(undefined,{weekday:"short"})}</div><div class="icon">${icon}</div><strong>${Math.round(data.daily.temperature_2m_max[i])}° <span class="muted">${Math.round(data.daily.temperature_2m_min[i])}°</span></strong><small>${label}</small><small>${data.daily.precipitation_probability_max?.[i] ?? 0}% rain</small></article>`;
    }).join("");
  } catch (error) {
    $("#weatherCondition").textContent = "Weather unavailable";
    $("#forecastGrid").innerHTML = `<div class="search-message">Weather data could not be loaded. <button class="mini-btn" id="retryWeather">Retry</button></div>`;
    $("#retryWeather")?.addEventListener("click",()=>selectDestination(city));
    showToast(error.message || "Unable to load weather");
  }
  persist();
}
async function convertCurrency(event) {
  event?.preventDefault();
  const amount = Number($("#currencyAmount").value), from = $("#fromCurrency").value, to = $("#toCurrency").value;
  const result = $("#currencyResult"), button = $("#convertBtn");
  if (!Number.isFinite(amount) || amount <= 0) { result.textContent = "Enter an amount greater than zero."; result.classList.remove("hidden"); return; }
  if (from === to) { result.innerHTML = `<strong>${formatMoney(amount,to)}</strong><span>Both currencies are the same.</span>`; result.classList.remove("hidden"); return; }
  button.disabled = true; button.textContent = "Converting...";
  result.classList.remove("hidden"); result.textContent = "Fetching latest available rate...";
  try {
    const response = await fetch(`https://api.frankfurter.dev/v1/latest?base=${from}&symbols=${to}`);
    if (!response.ok) throw new Error("Could not retrieve exchange rate");
    const data = await response.json(); const rate = data.rates[to], converted = amount * rate;
    result.innerHTML = `<span>${formatMoney(amount,from)} equals</span><strong>${formatMoney(converted,to)}</strong><span>1 ${from} = ${rate.toFixed(4)} ${to} · Rate date: ${data.date}</span>`;
  } catch (error) { result.textContent = `${error.message}. Please try again.`; }
  finally { button.disabled = false; button.innerHTML = 'Convert currency <span>→</span>'; }
}
function updateQuickStats() {
  $("#activityCount").textContent = state.activities.length;
  const spend = state.activities.reduce((sum,a)=>sum+(Number(a.cost)||0),0);
  $("#tripSpend").textContent = formatMoney(spend,"INR");
  $("#tripDays").textContent = new Set(state.activities.map(a=>a.date)).size;
  $("#savedCount").textContent = state.trips.length;
}
function openActivity(activity=null) {
  $("#activityForm").reset(); $("#activityError").textContent = "";
  $("#activityId").value = activity?.id || "";
  $("#activityModalTitle").textContent = activity ? "Edit activity" : "Add activity";
  $("#activityTitle").value = activity?.title || "";
  $("#activityDate").value = activity?.date || new Date().toISOString().slice(0,10);
  $("#activityCategory").value = activity?.category || "Sightseeing";
  $("#activityStart").value = activity?.start || "09:00";
  $("#activityEnd").value = activity?.end || "10:00";
  $("#activityLocation").value = activity?.location || "";
  $("#activityCost").value = activity?.cost ?? 0;
  $("#activityNotes").value = activity?.notes || "";
  $("#activityDialog").showModal();
}
function hasOverlap(candidate) {
  const start = candidate.start, end = candidate.end;
  return state.activities.find(a => a.date === candidate.date && a.id !== candidate.id && start < a.end && end > a.start);
}
function saveActivity(event) {
  event.preventDefault();
  const activity = {
    id: $("#activityId").value || crypto.randomUUID(), title: $("#activityTitle").value.trim(),
    date: $("#activityDate").value, category: $("#activityCategory").value,
    start: $("#activityStart").value, end: $("#activityEnd").value,
    location: $("#activityLocation").value.trim(), cost: Number($("#activityCost").value || 0),
    notes: $("#activityNotes").value.trim()
  };
  if (!activity.title || !activity.date || !activity.start || !activity.end || !activity.location) { $("#activityError").textContent = "Please complete all required fields."; return; }
  if (activity.end <= activity.start) { $("#activityError").textContent = "End time must be after start time."; return; }
  if (activity.cost < 0 || !Number.isFinite(activity.cost)) { $("#activityError").textContent = "Cost cannot be negative."; return; }
  const overlap = hasOverlap(activity);
  if (overlap && !confirm(`This overlaps with "${overlap.title}". Save anyway?`)) return;
  const index = state.activities.findIndex(a=>a.id===activity.id);
  if (index >= 0) state.activities[index] = activity; else state.activities.push(activity);
  persist(); $("#activityDialog").close(); renderItinerary(); showToast(index >= 0 ? "Activity updated." : "Activity added.");
}
function renderItinerary() {
  const date = $("#dateFilter").value, category = $("#categoryFilter").value;
  const filtered = state.activities.filter(a=>(!date||a.date===date)&&(category==="all"||a.category===category)).sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start));
  $("#itineraryDestination").textContent = state.destination ? `${state.destination.name} itinerary` : "My trip activities";
  $("#itinerarySummary").textContent = `${filtered.length} ${filtered.length===1?"activity":"activities"} · ${formatMoney(filtered.reduce((s,a)=>s+a.cost,0))} planned`;
  if (!filtered.length) { $("#itineraryList").innerHTML = '<div class="empty-card"><div class="empty-illustration">☷</div><strong>No activities found</strong><p>Add an activity or adjust your filters to see your plans.</p></div>'; return; }
  const groups = filtered.reduce((acc,a)=>(acc[a.date] ||= []).push(a),{});
  $("#itineraryList").innerHTML = Object.entries(groups).map(([day,items])=>`<section class="panel day-group"><div class="day-title"><h3>${dateLabel(day)}</h3><span>${items.length} activities · ${formatMoney(items.reduce((s,a)=>s+a.cost,0))}</span></div>${items.map(a=>`<div class="activity-card"><div class="activity-time">${a.start}<br><span class="muted">${a.end}</span></div><div class="activity-info"><strong>${escapeHtml(a.title)}</strong><p>${escapeHtml(a.location)}${a.notes?` · ${escapeHtml(a.notes)}`:""}</p><span class="category-pill">${escapeHtml(a.category)}</span></div><div class="activity-cost">${formatMoney(a.cost)}<div class="activity-actions"><button class="mini-btn" data-action="edit" data-id="${a.id}">Edit</button><button class="mini-btn" data-action="delete" data-id="${a.id}">Delete</button></div></div></div>`).join("")}</section>`).join("");
}
function saveTrip() {
  if (!state.destination && !state.activities.length) { showToast("Choose a destination or add activities before saving."); return; }
  $("#tripForm").reset(); $("#tripError").textContent = "";
  $("#tripName").value = state.destination ? `${state.destination.name} getaway` : "My trip";
  $("#tripDialog").showModal();
}
function submitTrip(event) {
  event.preventDefault();
  const name=$("#tripName").value.trim(), start=$("#tripStart").value, end=$("#tripEnd").value;
  if (!name || !start || !end) { $("#tripError").textContent="Please complete the required fields."; return; }
  if (end < start) { $("#tripError").textContent="End date cannot be before start date."; return; }
  const trip = {id:crypto.randomUUID(),name,start,end,budget:Number($("#tripBudget").value||0),notes:$("#tripNotes").value.trim(),destination:state.destination,activities:state.activities.map(a=>({...a})),createdAt:new Date().toISOString()};
  state.trips.push(trip); state.activeTripId=trip.id; persist(); $("#tripDialog").close(); renderSavedTrips(); showToast("Trip saved in this browser.");
}
function renderSavedTrips() {
  if (!state.trips.length) { $("#savedTripsGrid").innerHTML='<div class="empty-card"><div class="empty-illustration">▣</div><strong>No saved trips yet</strong><p>Choose a destination and save your trip to keep it here.</p></div>'; return; }
  $("#savedTripsGrid").innerHTML=state.trips.map(t=>`<article class="panel saved-card"><span class="eyebrow">SAVED JOURNEY</span><h3>${escapeHtml(t.name)}</h3><p>${escapeHtml(t.destination?.name ? `${t.destination.name}, ${t.destination.country||""}` : "Destination not selected")}</p><div class="saved-meta"><span>◷ ${t.start} — ${t.end}</span><span>☷ ${t.activities.length} activities</span></div><div class="saved-actions"><button class="button button-dark" data-trip-action="open" data-id="${t.id}">Open trip</button><button class="button button-outline" data-trip-action="duplicate" data-id="${t.id}">Duplicate</button><button class="button button-outline" data-trip-action="rename" data-id="${t.id}">Rename</button><button class="button button-danger" data-trip-action="delete" data-id="${t.id}">Delete</button></div></article>`).join("");
}
function handleSavedAction(action,id) {
  const trip=state.trips.find(t=>t.id===id); if(!trip)return;
  if(action==="open"){state.destination=trip.destination;state.activities=trip.activities.map(a=>({...a}));state.activeTripId=trip.id;persist();if(trip.destination)selectDestination(trip.destination);navigate("itinerary");showToast("Trip loaded.");}
  if(action==="duplicate"){const copy={...trip,id:crypto.randomUUID(),name:`${trip.name} (copy)`,createdAt:new Date().toISOString(),activities:trip.activities.map(a=>({...a,id:crypto.randomUUID()}))};state.trips.push(copy);persist();renderSavedTrips();showToast("Trip duplicated.");}
  if(action==="rename"){const name=prompt("Enter a new trip name:",trip.name);if(name?.trim()){trip.name=name.trim();persist();renderSavedTrips();}}
  if(action==="delete"&&confirm(`Delete "${trip.name}"?`)){state.trips=state.trips.filter(t=>t.id!==id);persist();renderSavedTrips();showToast("Trip deleted.");}
}
async function comparePlace(query) {
  const geo=await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1&language=en&format=json`);
  if(!geo.ok)throw new Error("Destination search failed");
  const city=(await geo.json()).results?.[0];if(!city)throw new Error(`No result for ${query}`);
  const weather=await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${city.latitude}&longitude=${city.longitude}&current=temperature_2m,weather_code&daily=precipitation_probability_max,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=7`);
  if(!weather.ok)throw new Error(`Weather unavailable for ${query}`);
  return {city,data:await weather.json()};
}
async function runComparison() {
  const one=$("#compareOne").value.trim(),two=$("#compareTwo").value.trim(),out=$("#compareResults");
  if(!one||!two){showToast("Enter two destination names.");return;}
  out.innerHTML='<div class="search-message">Comparing destinations...</div>';
  try{
    const [a,b]=await Promise.all([comparePlace(one),comparePlace(two)]);
    out.innerHTML=[a,b].map(({city,data})=>{const [condition,icon]=weatherInfo(data.current.weather_code);return `<article class="panel compare-card"><span class="eyebrow">${escapeHtml(city.country||"DESTINATION")}</span><h3>${escapeHtml(city.name)}</h3><div class="compare-weather"><span>${icon} ${condition}</span><br><strong>${Math.round(data.current.temperature_2m)}°C</strong><small class="muted">Current temperature</small></div><div class="compare-row"><span>Timezone</span><b>${escapeHtml(city.timezone||"—")}</b></div><div class="compare-row"><span>Rain chance today</span><b>${data.daily.precipitation_probability_max?.[0]??0}%</b></div><div class="compare-row"><span>Coordinates</span><b>${city.latitude.toFixed(2)}, ${city.longitude.toFixed(2)}</b></div><div class="compare-row"><span>7-day high average</span><b>${(data.daily.temperature_2m_max.reduce((s,n)=>s+n,0)/7).toFixed(1)}°C</b></div><div class="compare-row"><span>7-day low average</span><b>${(data.daily.temperature_2m_min.reduce((s,n)=>s+n,0)/7).toFixed(1)}°C</b></div></article>`;}).join("");
  }catch(error){out.innerHTML=`<div class="empty-card">${escapeHtml(error.message)}. Check the names and try again.</div>`;}
}
function bindEvents() {
  $("#searchInput").addEventListener("input",e=>{clearTimeout(state.searchTimer);const value=e.target.value;state.searchTimer=setTimeout(()=>searchCities(value),350);});
  $("#searchForm").addEventListener("submit",e=>{e.preventDefault();searchCities($("#searchInput").value);});
  $("#searchResults").addEventListener("click",e=>{const row=e.target.closest(".search-result");if(row)selectDestination($("#searchResults")._results[Number(row.dataset.index)]);});
  document.addEventListener("click",e=>{if(!e.target.closest(".global-search"))$("#searchResults").classList.add("hidden");});
  $("#focusSearch").addEventListener("click",()=>$("#searchInput").focus());
  $("#mainNav").addEventListener("click",e=>{const btn=e.target.closest("[data-view]");if(btn)navigate(btn.dataset.view);});
  $("#themeBtn").addEventListener("click",()=>setTheme(state.theme==="dark"?"light":"dark"));
  $("#settingsThemeBtn").addEventListener("click",()=>setTheme(state.theme==="dark"?"light":"dark"));
  $("#currencyForm").addEventListener("submit",convertCurrency);
  $("#swapCurrency").addEventListener("click",()=>{const from=$("#fromCurrency"),to=$("#toCurrency"),old=from.value;from.value=to.value;to.value=old;});
  $("#addActivityBtn").addEventListener("click",()=>openActivity());
  $("#addActivityQuick").addEventListener("click",()=>openActivity());
  $("#activityForm").addEventListener("submit",saveActivity);
  $("#closeActivity").addEventListener("click",()=>$("#activityDialog").close());
  $("#cancelActivity").addEventListener("click",()=>$("#activityDialog").close());
  $("#dateFilter").addEventListener("change",renderItinerary);$("#categoryFilter").addEventListener("change",renderItinerary);
  $("#itineraryList").addEventListener("click",e=>{const btn=e.target.closest("[data-action]");if(!btn)return;const activity=state.activities.find(a=>a.id===btn.dataset.id);if(btn.dataset.action==="edit")openActivity(activity);if(btn.dataset.action==="delete"&&confirm("Delete this activity?")){state.activities=state.activities.filter(a=>a.id!==btn.dataset.id);persist();renderItinerary();showToast("Activity deleted.");}});
  $("#saveTripBtn").addEventListener("click",saveTrip);$("#tripForm").addEventListener("submit",submitTrip);
  $("#closeTrip").addEventListener("click",()=>$("#tripDialog").close());$("#cancelTrip").addEventListener("click",()=>$("#tripDialog").close());
  $("#savedTripsGrid").addEventListener("click",e=>{const btn=e.target.closest("[data-trip-action]");if(btn)handleSavedAction(btn.dataset.tripAction,btn.dataset.id);});
  $("#compareBtn").addEventListener("click",runComparison);
  $("#refreshBtn").addEventListener("click",()=>{if(state.destination)selectDestination(state.destination);else showToast("Search for a destination first.");});
  $("#clearDataBtn").addEventListener("click",()=>{if(confirm("Permanently clear all TripWise trips and activities from this browser?")){state.trips=[];state.activities=[];state.destination=null;persist();renderSavedTrips();renderItinerary();showToast("Local data cleared.");}});
}
function init() {
  safeLoad();setTheme(state.theme);bindEvents();persist();navigate("dashboard");
  if(state.activeTripId){const trip=state.trips.find(t=>t.id===state.activeTripId);if(trip){state.activities=trip.activities||[];state.destination=trip.destination||null;}}
  if(state.destination)selectDestination(state.destination);
  updateQuickStats();
}
init();
