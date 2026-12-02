/* Weather page: photo background that follows the weather, hero + stats, day/hour forecast. */
(function () {
    'use strict';

    var root = document.getElementById('weather-app');
    if (!root) { return; }

    var main = root.querySelector('#wx-main');
    var canvas = root.querySelector('.wx-fx');
    var layers = root.querySelectorAll('.wx-bg');
    var searchEl = root.querySelector('.wx-search');
    var searchInput = root.querySelector('.wx-search-input');
    var searchBody = root.querySelector('.wx-search-body');

    var DEFAULT_QUERY = root.dataset.defaultQuery || 'Dhaka';
    var HISTORY_KEY = 'wx_search_history';
    var REFRESH_MS = 15 * 60 * 1000;

    /*
     * BACKGROUND PHOTOS (network images), one list per weather type.
     *   - a number  = Pexels photo id  (https://www.pexels.com/photo/<id>/)
     *   - a string  = any full image URL (Unsplash, your CDN, ...)
     * One photo is picked at random; if it fails to load the next one is
     * tried; if all fail, the CSS gradient for that weather shows instead.
     * Replace or extend the lists freely.
     */
    var PHOTOS = {
        'sunny':        [2017354, 6980153, 5502524, 2929211],
        'sunny-night':  [3262249, 365633, 1567069, 2498533],
        'cloudy':       [15211413, 5502524, 2929211],
        'cloudy-night': [365633, 15211450, 3262249],
        'overcast':     [15171911, 2310653, 31809293, 12372778],
        'rainy':        [4702157, 5989067, 14251132, 21835292, 15171911],
        'thunder':      [4871395, 9861710, 2373897, 53459],
        'snowy':        [1900205, 2016583, 2016572, 12875],
        'foggy':        [1423600, 5107843, 5877255, 9432828],
        'hazy':         [5107843, 1082666, 5877255],
        'dusty':        [1082666, 2929211, 1423600],
        // NIGHT variants. Any "<theme>-night" key missing here falls back to the day list
        // (dimmed by CSS .is-night). Add verified night photo ids to override.
        'overcast-night': [19928449, 3772353, 2768641],
        'foggy-night':    [19928449, 2768641, 3772353],
        'hazy-night':     [19928449, 3772353, 2768641]
    };

    /*
     * TIME-OF-DAY PHOTOS. Used when the weather is plain sunny / cloudy
     * (day or night). Rain, thunder, snow, fog, haze, dust and overcast keep
     * their weather photos above, because the weather matters more there.
     * The time used is the LOCAL time of the searched city, not the visitor's.
     *   early-morning 04-06 | morning 07-10 | noon 11-13
     *   afternoon 14-16     | evening 17-19 | night 20-03
     */
    var TIME_PHOTOS = {
        'early-morning': [706201, 2437289, 2887786, 29408050],
        'morning':       [3935575, 14057789, 1509607],
        'noon':          [7954165, 732548, 1249183, 2929211],
        'afternoon':     [2100002, 1237107, 1668910, 9311133],
        'evening':       [2550489, 3232767, 14433840, 18716580],
        'night':         [3262249, 365633, 1567069, 2498533]
    };
    var TIME_THEMES = { 'sunny': 1, 'sunny-night': 1, 'cloudy': 1, 'cloudy-night': 1 };

    // Returns a TIME_PHOTOS key, or null when the weather photo should be used instead
    function getPeriod(d, theme) {
        if (!TIME_THEMES[theme]) { return null; }
        var lt = d.location && d.location.localtime;
        if (!lt) { return null; }
        var h = parseLocal(lt).getHours();
        var p;
        if (h >= 4 && h < 7) { p = 'early-morning'; }
        else if (h >= 7 && h < 11) { p = 'morning'; }
        else if (h >= 11 && h < 14) { p = 'noon'; }
        else if (h >= 14 && h < 17) { p = 'afternoon'; }
        else if (h >= 17 && h < 20) { p = 'evening'; }
        else { p = 'night'; }
        // trust the API's day/night flag at the edges (polar summers, cloudy dark afternoons)
        var isDay = d.current && d.current.is_day === 1;
        if (!isDay) { p = 'night'; }
        if (isDay && p === 'night') { p = 'evening'; }
        return p;
    }

    var state = { query: null, data: null, day: 0, hour: 0, bgTheme: null };
    var refreshTimer = null;
    var debounceTimer = null;
    var suggestions = [];
    var loadingSuggestions = false;

    /* helpers */
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function round(n) { return (n == null || isNaN(n)) ? '--' : Math.round(n); }

    // "2026-12-02 14:30" or "2026-12-02" -> local Date (no timezone shifting)
    function parseLocal(s) {
        var m = String(s || '').match(/(\d+)-(\d+)-(\d+)(?:[ T](\d+):(\d+))?/);
        if (!m) { return new Date(NaN); }
        return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
    }
    // WeatherAPI icons are coloured 64px PNGs; use the 128px version (shown white via CSS)
    function iconUrl(icon) {
        if (!icon) { return ''; }
        var u = icon.indexOf('//') === 0 ? 'https:' + icon : icon;
        return u.replace('/64x64/', '/128x128/');
    }
    function fmt(date, opts) {
        try { return date.toLocaleDateString('en-US', opts); } catch (e) { return ''; }
    }
    function fmtHour(date) {
        try { return date.toLocaleTimeString('en-US', { hour: 'numeric' }); } catch (e) { return ''; }
    }

    /* weather type */
    // Returns { theme, fx }; fx = none | rain-* | snow-* | thunder
    function getWeatherType(current) {
        var isDay = current && current.is_day === 1;
        var t = ((current && current.condition && current.condition.text) || '').toLowerCase().trim();

        if (t.indexOf('thunder') > -1) { return { theme: 'thunder', fx: 'thunder' }; }

        if (t.indexOf('heavy rain') > -1 || t.indexOf('torrential') > -1 ||
            ['moderate or heavy rain shower', 'moderate or heavy freezing rain',
             'moderate or heavy sleet', 'moderate or heavy sleet showers'].indexOf(t) > -1) {
            return { theme: 'rainy', fx: 'rain-heavy' };
        }
        if (['moderate rain', 'moderate rain at times', 'light rain shower', 'light freezing rain',
             'light sleet', 'light sleet showers', 'freezing drizzle', 'heavy freezing drizzle'].indexOf(t) > -1) {
            return { theme: 'rainy', fx: 'rain-mid' };
        }
        if (['light rain', 'patchy light rain', 'patchy rain possible', 'light drizzle',
             'patchy light drizzle', 'patchy freezing drizzle possible'].indexOf(t) > -1) {
            return { theme: 'rainy', fx: 'rain-light' };
        }
        if (['heavy snow', 'patchy heavy snow', 'blizzard', 'moderate or heavy snow showers',
             'moderate or heavy showers of ice pellets'].indexOf(t) > -1) {
            return { theme: 'snowy', fx: 'snow-heavy' };
        }
        if (['moderate snow', 'patchy moderate snow', 'blowing snow', 'ice pellets',
             'light showers of ice pellets'].indexOf(t) > -1) {
            return { theme: 'snowy', fx: 'snow-mid' };
        }
        if (['light snow', 'patchy light snow', 'patchy snow possible', 'light snow showers',
             'patchy sleet possible'].indexOf(t) > -1) {
            return { theme: 'snowy', fx: 'snow-light' };
        }
        if (t === 'fog' || t === 'freezing fog' || t === 'mist') { return { theme: 'foggy', fx: 'none' }; }
        if (t.indexOf('haz') > -1 || t.indexOf('smoke') > -1) { return { theme: 'hazy', fx: 'none' }; }
        if (t.indexOf('dust') > -1 || t.indexOf('sand') > -1) { return { theme: 'dusty', fx: 'none' }; }
        if (t === 'overcast') { return { theme: 'overcast', fx: 'none' }; }
        if (t === 'cloudy' || t === 'partly cloudy') {
            return { theme: isDay ? 'cloudy' : 'cloudy-night', fx: 'none' };
        }
        if (t === 'sunny' || t === 'clear') {
            return { theme: isDay ? 'sunny' : 'sunny-night', fx: 'none' };
        }
        return { theme: isDay ? 'cloudy' : 'cloudy-night', fx: 'none' };
    }

    /* photo background */
    var bgToken = 0;
    var activeLayer = -1;

    function photoUrl(entry) {
        if (typeof entry === 'string') { return entry; }
        var w = window.innerWidth > 1200 ? 1920 : (window.innerWidth > 700 ? 1400 : 900);
        return 'https://images.pexels.com/photos/' + entry + '/pexels-photo-' + entry +
            '.jpeg?auto=compress&cs=tinysrgb&w=' + w;
    }
    function showPhoto(url) {
        var nextIdx = activeLayer === 0 ? 1 : 0;
        layers[nextIdx].style.backgroundImage = 'url("' + url + '")';
        layers[nextIdx].classList.add('is-on');
        if (activeLayer > -1) { layers[activeLayer].classList.remove('is-on'); }
        activeLayer = nextIdx;
    }
    function setBackground(theme) {
        if (state.bgTheme === theme) { return; }        // same weather: keep current photo
        state.bgTheme = theme;
        var list = PHOTOS[theme] || TIME_PHOTOS[theme] || PHOTOS[theme.replace(/-night$/, '')] || PHOTOS.cloudy;
        var start = Math.floor(Math.random() * list.length);
        var token = ++bgToken;
        (function attempt(n) {
            if (token !== bgToken) { return; }
            if (n >= list.length) {                      // nothing loaded: fall back to the gradient
                layers.forEach(function (l) { l.classList.remove('is-on'); });
                activeLayer = -1;
                return;
            }
            var url = photoUrl(list[(start + n) % list.length]);
            var img = new Image();
            img.onload = function () { if (token === bgToken) { showPhoto(url); } };
            img.onerror = function () { attempt(n + 1); };
            img.src = url;
        })(0);
    }

    /* icons */
    var SVG = function (inner) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + inner + '</svg>'; };
    var ICON = {
        humidity: SVG('<path d="M12 3.5c3.2 4.1 5.5 6.9 5.5 10a5.5 5.5 0 0 1-11 0c0-3.1 2.3-5.9 5.5-10z"/>'),
        pressure: SVG('<path d="M4.5 17a8 8 0 1 1 15 0"/><path d="M12 14.5l3.6-4.6"/><circle cx="12" cy="14.8" r="1"/>'),
        rain: SVG('<path d="M7 14.5a4 4 0 0 1-.5-7.97A5.5 5.5 0 0 1 17 6a3.8 3.8 0 0 1 .5 7.5"/><path d="M8.5 17.5l-1 2.5M12.5 17.5l-1 2.5M16.5 17.5l-1 2.5"/>'),
        wind: SVG('<path d="M3 9h10a2.5 2.5 0 1 0-2.5-2.5"/><path d="M3 13h14a2.5 2.5 0 1 1-2.5 2.5"/><path d="M3 17h6"/>')
    };

    /* rendering */
    function currentHourIndex(data) {
        var lt = data.location && data.location.localtime;
        var hours = data.forecast && data.forecast.forecastday && data.forecast.forecastday[0] &&
            data.forecast.forecastday[0].hour;
        if (!lt || !hours) { return 0; }
        var h = parseLocal(lt).getHours();
        for (var i = 0; i < hours.length; i++) {
            if (parseLocal(hours[i].time).getHours() === h) { return i; }
        }
        return 0;
    }
    function forecastDays() {
        return (state.data && state.data.forecast && state.data.forecast.forecastday) || [];
    }

    function statItem(icon, label, value, unit) {
        return '<div class="wx-stat">' + ICON[icon] + '<div><span class="wx-stat-label">' + label +
            '</span><span class="wx-stat-value">' + value + (unit ? '<small>' + unit + '</small>' : '') +
            '</span></div></div>';
    }

    function renderTop(d) {
        var cur = d.current || {};
        var loc = d.location || {};
        var cond = cur.condition || {};
        var today = forecastDays()[0];
        var rain = Math.max((today && today.day && today.day.daily_chance_of_rain) || 0,
                            (today && today.day && today.day.daily_chance_of_snow) || 0);

        return '<div class="wx-top">' +
            '<section class="wx-hero">' +
              '<img class="wx-hero-ico" src="' + esc(iconUrl(cond.icon)) + '" alt="">' +
              '<h1 class="wx-cond">' + esc(cond.text) + '</h1>' +
              '<div class="wx-city">' + esc([loc.name, loc.country].filter(Boolean).join(', ')) + '</div>' +
              '<div class="wx-temp">' + round(cur.temp_c) + '<small>°C</small></div>' +
              '<div class="wx-links">' +
                '<button type="button" class="wx-link" data-action="open-search"><i class="fa fa-map-marker"></i> Change location</button>' +
                '<button type="button" class="wx-link" data-action="locate"><i class="fa fa-crosshairs"></i> Use my location</button>' +
              '</div>' +
            '</section>' +
            '<section class="wx-stats" aria-label="Current conditions">' +
              statItem('humidity', 'Humidity', cur.humidity == null ? '--' : cur.humidity, '%') +
              statItem('pressure', 'Air pressure', round(cur.pressure_mb), 'hPa') +
              statItem('rain', 'Chance of rain', rain, '%') +
              statItem('wind', 'Wind speed', (cur.wind_kph == null ? '--' : (Math.round(cur.wind_kph * 10) / 10)), 'km/h') +
            '</section>' +
          '</div>';
    }

    function renderForecastShell() {
        return '<section class="wx-forecast">' +
            '<div class="wx-daybar">' +
              '<button type="button" class="wx-circle" data-day="-1" aria-label="Previous day"><i class="fa fa-chevron-left"></i></button>' +
              '<div class="wx-dayname"><strong class="wx-day-title"></strong><span class="wx-day-meta"></span></div>' +
              '<button type="button" class="wx-circle" data-day="1" aria-label="Next day"><i class="fa fa-chevron-right"></i></button>' +
            '</div>' +
            '<div class="wx-hourly">' +
              '<div class="wx-sel" aria-live="polite"></div>' +
              '<div class="wx-hours-wrap"><div class="wx-hours"></div></div>' +
              '<div class="wx-arrows">' +
                '<button type="button" class="wx-circle" data-scroll="-1" aria-label="Scroll hours back"><i class="fa fa-chevron-left"></i></button>' +
                '<button type="button" class="wx-circle" data-scroll="1" aria-label="Scroll hours forward"><i class="fa fa-chevron-right"></i></button>' +
              '</div>' +
            '</div>' +
          '</section>';
    }

    // Fill the day bar + hour strip for state.day
    function fillDay(scrollToSel) {
        var days = forecastDays();
        var f = days[state.day];
        if (!f) { return; }
        var date = parseLocal(f.date);
        var title = main.querySelector('.wx-day-title');
        var meta = main.querySelector('.wx-day-meta');
        title.textContent = fmt(date, { weekday: 'long' });
        meta.textContent = (state.day === 0 ? 'Today · ' : '') + fmt(date, { month: 'short', day: 'numeric' }) +
            ' · ' + round(f.day && f.day.maxtemp_c) + '° / ' + round(f.day && f.day.mintemp_c) + '°';

        main.querySelector('[data-day="-1"]').disabled = state.day <= 0;
        main.querySelector('[data-day="1"]').disabled = state.day >= days.length - 1;

        var nowIdx = state.day === 0 ? currentHourIndex(state.data) : -1;
        main.querySelector('.wx-hours').innerHTML = (f.hour || []).map(function (h, i) {
            var rain = Math.max(h.chance_of_rain || 0, h.chance_of_snow || 0);
            return '<button type="button" class="wx-hr" data-hour="' + i + '">' +
                '<span class="wx-hr-t">' + (i === nowIdx ? 'Now' : esc(fmtHour(parseLocal(h.time)))) + '</span>' +
                '<span class="wx-hr-v">' + round(h.temp_c) + '<small>°C</small></span>' +
                '<span class="wx-hr-r">' + (rain >= 30 ? '<i class="fa fa-tint"></i> ' + rain + '%' : '') + '</span>' +
                '</button>';
        }).join('');
        updateSel(scrollToSel);
    }

    // Update the highlighted hour card on the left of the strip
    function updateSel(scroll) {
        var f = forecastDays()[state.day];
        var h = f && f.hour && f.hour[state.hour];
        var sel = main.querySelector('.wx-sel');
        if (!h || !sel) { return; }
        var isNow = state.day === 0 && state.hour === currentHourIndex(state.data);
        var c = h.condition || {};
        sel.innerHTML =
            '<span class="wx-sel-t">' + (isNow ? 'Now' : esc(fmtHour(parseLocal(h.time)))) + '</span>' +
            '<span class="wx-sel-v">' + round(h.temp_c) + '<small>°C</small></span>' +
            '<span class="wx-sel-f">Feels like ' + round(h.feelslike_c) + '°C</span>' +
            '<span class="wx-sel-c"><img src="' + esc(iconUrl(c.icon)) + '" alt="">' + esc(c.text) + '</span>';

        var btns = main.querySelectorAll('.wx-hr');
        var selBtn = null;
        btns.forEach(function (b) {
            var on = +b.dataset.hour === state.hour;
            b.classList.toggle('is-sel', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
            if (on) { selBtn = b; }
        });
        if (scroll && selBtn) {
            var scroller = main.querySelector('.wx-hours');
            requestAnimationFrame(function () {
                scroller.scrollTo({ left: Math.max(0, selBtn.offsetLeft - 8), behavior: 'smooth' });
            });
        }
    }

    function render(d, keepSelection) {
        var type = getWeatherType(d.current);
        var period = getPeriod(d, type.theme);          // null for rain/snow/fog/etc.
        root.className = root.className.replace(/\b(theme|period)-[\w-]+/g, '').replace(/\s+/g, ' ').trim() +
            ' theme-' + type.theme + (period ? ' period-' + period : '');
        var isDay = d.current && d.current.is_day === 1;
        var bgKey = period || ((isDay || /-night$/.test(type.theme)) ? type.theme : type.theme + '-night');
        root.classList.toggle('is-night', !isDay);
        setBackground(bgKey);
        startFx(type.fx);

        if (!keepSelection) {
            state.day = 0;
            state.hour = currentHourIndex(d);
        }
        main.innerHTML = renderTop(d) + renderForecastShell();
        fillDay(true);
    }

    function renderLoading() {
        main.innerHTML = '<div class="wx-center"><div class="wx-spinner"></div></div>';
    }
    function renderError(msg) {
        main.innerHTML = '<div class="wx-center wx-error"><i class="fa fa-cloud"></i>' +
            '<p>Couldn\'t load weather data</p><small>' + esc(msg || '') + '</small>' +
            '<button type="button" class="wx-btn" data-action="retry">Try again</button></div>';
    }

    /* data load */
    function load(query, silent) {
        var sameQuery = state.query === query;
        state.query = query;
        if (!silent || !state.data) { renderLoading(); }
        return fetch('/weather/data?q=' + encodeURIComponent(query), { headers: { Accept: 'application/json' } })
            .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, json: j }; }); })
            .then(function (res) {
                if (!res.ok || res.json.error) { throw new Error(res.json.error || 'No data found'); }
                state.data = res.json;
                render(res.json, !!silent && sameQuery);
            })
            .catch(function (e) {
                if (silent && state.data) { return; } // keep old data on background refresh failure
                renderError(e.message);
            })
            .finally(scheduleRefresh);
    }

    function scheduleRefresh() {
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(function () {
            if (state.query) { load(state.query, true); }
        }, REFRESH_MS);
    }

    // Browser location, falls back to the default city
    function locate() {
        if (!navigator.geolocation) { return load(DEFAULT_QUERY); }
        renderLoading();
        navigator.geolocation.getCurrentPosition(
            function (pos) { load(pos.coords.latitude.toFixed(4) + ',' + pos.coords.longitude.toFixed(4)); },
            function () { load(DEFAULT_QUERY); },
            { timeout: 6000, maximumAge: 10 * 60 * 1000 }
        );
    }

    /* search + history */
    function getHistory() {
        try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch (e) { return []; }
    }
    function setHistory(list) {
        try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list)); } catch (e) { /* ignore */ }
    }
    function saveHistory(q) {
        q = q.trim();
        if (!q) { return; }
        var list = getHistory().filter(function (x) { return x.toLowerCase() !== q.toLowerCase(); });
        list.unshift(q);
        setHistory(list.slice(0, 20));
    }

    function openSearch() {
        searchEl.hidden = false;
        document.body.classList.add('wx-no-scroll');
        searchInput.value = '';
        suggestions = [];
        renderSearchBody();
        setTimeout(function () { searchInput.focus(); }, 50);
    }
    function closeSearch() {
        searchEl.hidden = true;
        document.body.classList.remove('wx-no-scroll');
    }
    function submitSearch(q) {
        q = (q || '').trim();
        if (!q) { return; }
        saveHistory(q);
        closeSearch();
        load(q);
    }

    function highlight(full, query) {
        var i = full.toLowerCase().indexOf(query.toLowerCase());
        if (!query || i < 0) { return '<span class="dim">' + esc(full) + '</span>'; }
        return '<span><span class="dim">' + esc(full.slice(0, i)) + '</span><b>' + esc(full.slice(i, i + query.length)) +
            '</b><span class="dim">' + esc(full.slice(i + query.length)) + '</span></span>';
        }

    function renderSearchBody() {
        var q = searchInput.value.trim();
        if (q) {
            if (loadingSuggestions && !suggestions.length) {
                searchBody.innerHTML = '<div class="wx-center small"><div class="wx-spinner sm"></div></div>';
            } else if (!suggestions.length) {
                searchBody.innerHTML = '<div class="wx-empty"><i class="fa fa-search"></i><p>Press Enter to search "' + esc(q) + '"</p></div>';
            } else {
                searchBody.innerHTML = '<ul class="wx-suggestions">' + suggestions.map(function (s, i) {
                    return '<li data-suggest="' + i + '"><i class="fa fa-map-marker"></i>' + highlight(s, q) + '</li>';
                }).join('') + '</ul>';
            }
            return;
        }
        var hist = getHistory();
        if (!hist.length) {
            searchBody.innerHTML = '<div class="wx-empty"><i class="fa fa-history"></i><p>No recent searches</p></div>';
            return;
        }
        searchBody.innerHTML = '<div class="wx-hist-title"><i class="fa fa-history"></i> Recent searches</div>' +
            hist.map(function (h, i) {
                return '<div class="wx-hist" data-hist="' + i + '"><i class="fa fa-clock-o"></i><span>' + esc(h) +
                    '</span><button type="button" class="wx-hist-del" data-del="' + i + '" aria-label="Remove"><i class="fa fa-times"></i></button></div>';
            }).join('');
    }

    function fetchSuggestions(q) {
        loadingSuggestions = true;
        renderSearchBody();
        fetch('/weather/search?q=' + encodeURIComponent(q))
            .then(function (r) { return r.ok ? r.json() : []; })
            .catch(function () { return []; })
            .then(function (list) {
                if (searchInput.value.trim() !== q) { return; } // outdated response
                suggestions = Array.isArray(list) ? list : [];
                loadingSuggestions = false;
                renderSearchBody();
            });
    }

    searchInput.addEventListener('input', function () {
        var q = searchInput.value.trim();
        clearTimeout(debounceTimer);
        if (!q) { suggestions = []; loadingSuggestions = false; renderSearchBody(); return; }
        debounceTimer = setTimeout(function () { fetchSuggestions(q); }, 400);
    });
    searchInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { submitSearch(searchInput.value); }
        if (e.key === 'Escape') { closeSearch(); }
    });
    searchEl.addEventListener('click', function (e) {
        if (e.target === searchEl) { closeSearch(); return; }
        var del = e.target.closest('[data-del]');
        if (del) {
            var list = getHistory(); list.splice(+del.dataset.del, 1); setHistory(list); renderSearchBody();
            return;
        }
        var hist = e.target.closest('[data-hist]');
        if (hist) { submitSearch(getHistory()[+hist.dataset.hist]); return; }
        var sg = e.target.closest('[data-suggest]');
        if (sg) { submitSearch(suggestions[+sg.dataset.suggest]); }
    });
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !searchEl.hidden) { closeSearch(); }
    });

    /* global clicks */
    root.addEventListener('click', function (e) {
        var act = e.target.closest('[data-action]');
        if (act) {
            var a = act.dataset.action;
            if (a === 'open-search') { openSearch(); }
            else if (a === 'close-search') { closeSearch(); }
            else if (a === 'locate') { locate(); }
            else if (a === 'retry') { load(state.query || DEFAULT_QUERY); }
            return;
        }
        var dayBtn = e.target.closest('[data-day]');
        if (dayBtn && !dayBtn.disabled) {
            var next = state.day + (+dayBtn.dataset.day);
            var days = forecastDays();
            if (next >= 0 && next < days.length) {
                state.day = next;
                // today: current hour; other days: midday
                state.hour = next === 0 ? currentHourIndex(state.data) : 12;
                fillDay(true);
            }
            return;
        }
        var hrBtn = e.target.closest('[data-hour]');
        if (hrBtn) { state.hour = +hrBtn.dataset.hour; updateSel(false); return; }
        var sc = e.target.closest('[data-scroll]');
        if (sc) {
            var box = main.querySelector('.wx-hours');
            if (box) { box.scrollBy({ left: +sc.dataset.scroll * box.clientWidth * 0.8, behavior: 'smooth' }); }
        }
    });

    /* rain / snow animation */
    var fx = { raf: null, parts: [], kind: 'none', w: 0, h: 0 };
    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var ctx = canvas.getContext && canvas.getContext('2d');

    function sizeCanvas() {
        var r = root.getBoundingClientRect();
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        fx.w = r.width; fx.h = r.height;
        canvas.width = fx.w * dpr; canvas.height = fx.h * dpr;
        canvas.style.width = fx.w + 'px'; canvas.style.height = fx.h + 'px';
        if (ctx) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
    }
    function stopFx() {
        if (fx.raf) { cancelAnimationFrame(fx.raf); fx.raf = null; }
        if (ctx) { ctx.clearRect(0, 0, fx.w, fx.h); }
        root.classList.remove('wx-flash');
    }
    function startFx(kind) {
        stopFx();
        fx.kind = kind;
        if (!ctx || kind === 'none' || reduceMotion) { return; }
        sizeCanvas();
        var isSnow = kind.indexOf('snow') === 0;
        var level = kind.slice(-5) === 'heavy' || kind === 'thunder' ? 3 : (kind.slice(-3) === 'mid' ? 2 : 1);
        var count = Math.round(Math.min(fx.w, 1400) / (isSnow ? 9 : 7)) * level * (isSnow ? 0.6 : 0.5);
        fx.parts = [];
        for (var i = 0; i < count; i++) {
            fx.parts.push({
                x: Math.random() * fx.w, y: Math.random() * fx.h,
                v: isSnow ? 0.6 + Math.random() * 1.2 : 9 + Math.random() * 8,
                l: 10 + Math.random() * 12, r: 1 + Math.random() * 2.4, d: Math.random() * Math.PI * 2
            });
        }
        (function frame() {
            ctx.clearRect(0, 0, fx.w, fx.h);
            if (isSnow) {
                ctx.fillStyle = 'rgba(255,255,255,0.85)';
                fx.parts.forEach(function (p) {
                    p.y += p.v; p.d += 0.02; p.x += Math.sin(p.d) * 0.6;
                    if (p.y > fx.h) { p.y = -5; p.x = Math.random() * fx.w; }
                    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill();
                });
            } else {
                ctx.strokeStyle = 'rgba(210,225,255,0.45)'; ctx.lineWidth = 1;
                ctx.beginPath();
                fx.parts.forEach(function (p) {
                    p.y += p.v; p.x -= p.v * 0.18;
                    if (p.y > fx.h) { p.y = -p.l; p.x = Math.random() * (fx.w + 100); }
                    ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.l * 0.18, p.y - p.l);
                });
                ctx.stroke();
                if (kind === 'thunder' && Math.random() < 0.004) {
                    root.classList.add('wx-flash');
                    setTimeout(function () { root.classList.remove('wx-flash'); }, 120);
                }
            }
            fx.raf = requestAnimationFrame(frame);
        })();
    }
    var resizeT;
    window.addEventListener('resize', function () {
        clearTimeout(resizeT);
        resizeT = setTimeout(function () { if (fx.kind !== 'none') { startFx(fx.kind); } }, 200);
    });
    document.addEventListener('visibilitychange', function () {
        if (document.hidden) { stopFx(); }
        else if (fx.kind !== 'none') { startFx(fx.kind); }
    });

    /* boot */
    locate();
})();