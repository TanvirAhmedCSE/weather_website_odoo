from odoo import fields, models


class ResConfigSettings(models.TransientModel):
    _inherit = 'res.config.settings'

    weather_api_key = fields.Char(
        string='WeatherAPI Key',
        config_parameter='weather_website.api_key',
    )
    weather_default_query = fields.Char(
        string='Default Location',
        config_parameter='weather_website.default_query',
        default='Dhaka',
        help='Used when the visitor does not allow browser location access.',
    )
