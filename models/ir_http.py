import logging

from odoo import models
from odoo.http import request

_logger = logging.getLogger(__name__)


class IrHttp(models.AbstractModel):
    _inherit = 'ir.http'

    @classmethod
    def _dispatch(cls, *args, **kwargs):
        """On the 'Weather' website, "/" always shows the weather app.

        This runs before any controller, so it does not matter which other
        module (e.g. a real-estate site) also handles "/".
        """
        try:
            req = request.httprequest
            if req.method == 'GET' and req.path == '/':
                website = getattr(request, 'website', None)
                if website and website.is_weather_site:
                    from odoo.addons.weather_website.controllers.main import WeatherController
                    response = WeatherController._render_weather()
                    if getattr(response, 'is_qweb', False):
                        response.flatten()
                    return response
        except Exception:  # never break the other website
            _logger.exception('weather_website: could not serve "/"')
        return super()._dispatch(*args, **kwargs)
