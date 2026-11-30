"""Short, human addresses from OpenStreetMap results."""
from backend.website.geocoding import search_label, short_address


def place(**address):
    return {'display_name': 'x, y', 'address': address}


def test_street_and_number_without_street_type():
    assert short_address(place(road='улица Толе би', house_number='59')) == 'Толе би, 59'
    assert short_address(place(road='проспект Абая', house_number='10')) == 'пр. Абая, 10'
    assert short_address(place(road='Абай даңғылы', house_number='3')) == 'Абай, 3'


def test_number_only_building_never_shows_a_bare_number():
    assert short_address(place(house_number='59'), fallback_street='Толе би') == 'Толе би, 59'
    assert short_address(place(house_number='7', neighbourhood='микрорайон Самал-2')) == 'мкр Самал-2, 7'
    assert short_address(place(house_number='7')) == 'дом 7'


def test_point_without_building_uses_street_or_area():
    assert short_address(place(road='улица Сатпаева')) == 'Сатпаева'
    assert short_address(place(suburb='Медеуский район')) == 'Медеуский район'


def test_search_results_keep_the_place_name():
    result = {'display_name': 'КБТУ', 'name': 'КБТУ', 'address': {'road': 'улица Толе би', 'house_number': '59'}}
    assert search_label(result) == 'КБТУ — Толе би, 59'
