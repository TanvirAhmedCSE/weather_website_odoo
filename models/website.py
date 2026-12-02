from urllib.parse import urlsplit

from odoo import api, fields, models


class Website(models.Model):
    _inherit = 'website'

    is_weather_site = fields.Boolean(
        string='Weather Website', default=False, copy=False,
        help='If set, the main page (/) of this website is the weather page.',
    )

    @api.model
    def _weather_ensure_site(self):
        """Create the standalone 'Weather' website record (once)."""
        site = self.sudo().search([('is_weather_site', '=', True)], limit=1)
        if site:
            return site

        base = self.env['ir.config_parameter'].sudo().get_param(
            'web.base.url', 'http://localhost:8069')
        u = urlsplit(base)
        host = u.hostname or 'localhost'
        scheme = u.scheme or 'http'
        port = f':{u.port}' if u.port else ''
        if host == 'localhost':
            domain = f'{scheme}://127.0.0.1{port}'
        elif host == '127.0.0.1':
            domain = f'{scheme}://localhost{port}'
        else:
            domain = f'{scheme}://weather.{host}{port}'

        # a domain can only point to one website
        if self.sudo().search_count([('domain', '=', domain)]):
            domain = False

        return self.sudo().create({
            'name': 'Weather Website',
            'domain': domain,
            'is_weather_site': True,
        })
