{
    'name': 'Website Weather',
    'version': '19.0.1.0.0',
    'category': 'Website',
    'summary': 'Responsive weather page (current, hourly, 7-day forecast, city search) powered by WeatherAPI',
    'depends': ['website'],
    'data': [
        'views/res_config_settings_views.xml',
        'views/weather_templates.xml',
        'data/weather_site.xml',
    ],
    'assets': {
        'web.assets_frontend': [
            'weather_website/static/src/css/weather.css',
            'weather_website/static/src/js/weather.js',
        ],
    },
    'license': 'LGPL-3',
    'installable': True,
    'application': False,
}
