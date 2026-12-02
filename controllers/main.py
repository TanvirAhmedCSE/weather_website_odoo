import logging
import time

import requests

from odoo import http
from odoo.http import request
from odoo.addons.website.controllers.main import Website

_logger = logging.getLogger(__name__)

API_BASE = 'https://api.weatherapi.com/v1'
CACHE_TTL = 600  # seconds; protects API quota
_cache = {}


class WeatherController(http.Controller):

    # helpers
    @staticmethod
    def _param(name, default=''):
        return request.env['ir.config_parameter'].sudo().get_param(name, default)

    @staticmethod
    def _json(payload, status=200):
        return request.make_json_response(payload, status=status)

    def _call_api(self, endpoint, params):
        """Call WeatherAPI. The key stays on the server, never sent to browser."""
        key = self._param('weather_website.api_key')
        if not key:
            return None, 'Weather API key is not configured (Settings > Weather).'
        params = dict(params, key=key)
        try:
            resp = requests.get(f'{API_BASE}/{endpoint}', params=params, timeout=10)
        except requests.RequestException as e:
            _logger.warning('WeatherAPI request failed: %s', e)
            return None, 'Could not reach the weather service.'
        try:
            data = resp.json()
        except ValueError:
            return None, 'Invalid response from weather service.'
        if resp.status_code != 200:
            msg = (data.get('error') or {}).get('message') if isinstance(data, dict) else None
            return None, msg or 'No data found'
        return data, None

    # routes
    @staticmethod
    def _render_weather():
        return request.render('weather_website.weather_page', {
            'default_query': WeatherController._param(
                'weather_website.default_query', 'Dhaka') or 'Dhaka',
        })

    # /weather always works on the Weather website (and 404s on other websites).
    @http.route('/weather', type='http', auth='public', website=True, sitemap=False)
    def weather_page(self, **kw):
        if not request.website.is_weather_site:
            return request.not_found()
        return self._render_weather()

    @http.route('/weather/data', type='http', auth='public', website=True,
                methods=['GET'], sitemap=False)
    def weather_data(self, q='', **kw):
        q = (q or '').strip()[:100]
        if not q:
            return self._json({'error': 'Missing location'}, 400)

        cache_key = q.lower()
        hit = _cache.get(cache_key)
        if hit and time.time() - hit[0] < CACHE_TTL:
            return self._json(hit[1])

        data, err = self._call_api('forecast.json', {'q': q, 'days': 7})
        if err:
            return self._json({'error': err}, 400)

        if len(_cache) > 200:
            _cache.clear()
        _cache[cache_key] = (time.time(), data)
        return self._json(data)

    @http.route('/weather/search', type='http', auth='public', website=True,
                methods=['GET'], sitemap=False)
    def weather_search(self, q='', **kw):
        q = (q or '').strip()[:100]
        if not q:
            return self._json([])
        data, err = self._call_api('search.json', {'q': q})
        if err or not isinstance(data, list):
            return self._json([])
        results = []
        for item in data:
            parts = [item.get('name'), item.get('region'), item.get('country')]
            results.append(', '.join(p for p in parts if p))
        return self._json(results)


class WeatherWebsite(Website):
    """On the 'Weather' website, the main page (/) is the weather app."""

    @http.route()
    def index(self, **kw):
        if request.website.is_weather_site:
            return WeatherController._render_weather()
        return super().index(**kw)
