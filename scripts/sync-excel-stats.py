import json
import sys
from datetime import datetime, timezone
from pathlib import Path

from openpyxl import load_workbook


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "data" / "excel-current.json"


def normalized(value):
    return str(value or "").strip().lower().replace("ó", "o").replace("í", "i")


def find_sheet(workbook, required_headers):
    required = {normalized(header) for header in required_headers}
    for sheet in workbook.worksheets:
        headers = {normalized(cell.value) for cell in sheet[1] if cell.value is not None}
        if required.issubset(headers):
            return sheet
    raise ValueError(f"No se encontro una hoja con: {', '.join(required_headers)}")


def rows_as_dicts(sheet):
    headers = [str(cell.value or "").strip() for cell in sheet[1]]
    for values in sheet.iter_rows(min_row=2, values_only=True):
        row = dict(zip(headers, values))
        if any(value not in (None, "") for value in values):
            yield row


def number(value):
    try:
        return int(value or 0)
    except (TypeError, ValueError):
        return 0


def main():
    if len(sys.argv) < 2:
        raise SystemExit("Arrastra el Excel sobre actualizar-estadisticas.bat o indica su ruta.")

    source = Path(sys.argv[1].strip('"')).expanduser().resolve()
    if not source.exists():
        raise SystemExit(f"No se encontro el archivo: {source}")

    workbook = load_workbook(source, data_only=True, read_only=True)
    summary_sheet = find_sheet(workbook, ["ID_Jugador", "Nombre (auto)", "PJ", "Minutos", "Goles", "Asistencias"])
    player_sheet = find_sheet(workbook, ["ID_Jugador", "Nombre", "Posición", "Dorsal"])

    positions = {
        number(row.get("ID_Jugador")): row.get("Posición") or ""
        for row in rows_as_dicts(player_sheet)
        if row.get("ID_Jugador") is not None
    }

    players = []
    for row in rows_as_dicts(summary_sheet):
        name = row.get("Nombre (auto)")
        if not name:
            continue
        goals = number(row.get("Goles"))
        assists = number(row.get("Asistencias"))
        players.append({
            "player": str(name).strip(),
            "position": positions.get(number(row.get("ID_Jugador")), ""),
            "played": number(row.get("PJ")),
            "minutes": number(row.get("Minutos")),
            "goals": goals,
            "assists": assists,
            "goalAssist": goals + assists,
        })

    def ranking(key):
        return sorted(players, key=lambda item: (item[key], item["minutes"]), reverse=True)[:5]

    match_sheet = find_sheet(workbook, ["ID_Partido", "Torneo", "Goles_Favor", "Goles_Contra", "Resultado"])
    matches = list(rows_as_dicts(match_sheet))

    def performance(rows):
        return {
            "played": len(rows),
            "wins": sum(normalized(row.get("Resultado")) == "victoria" for row in rows),
            "draws": sum(normalized(row.get("Resultado")) == "empate" for row in rows),
            "losses": sum(normalized(row.get("Resultado")) == "derrota" for row in rows),
            "goalsFor": sum(number(row.get("Goles_Favor")) for row in rows),
            "goalsAgainst": sum(number(row.get("Goles_Contra")) for row in rows),
        }

    stats = {
        "source": "Excel Rendimiento AUTO Alianza Lima 2026",
        "sourceFile": source.name,
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "teamPerformance": {
            "total": performance(matches),
            "Liga 1": performance([row for row in matches if normalized(row.get("Torneo")) == "liga 1"]),
            "Libertadores": performance([row for row in matches if normalized(row.get("Torneo")) == "libertadores"]),
        },
        "topScorers": [
        {"player": item["player"], "position": item["position"], "goals": item["goals"]}
        for item in ranking("goals")
        ],
        "rankings": {
            "goles": ranking("goals"),
            "asistencias": ranking("assists"),
            "ga": ranking("goalAssist"),
        },
        "playerStats": players,
    }

    with OUTPUT.open("w", encoding="utf-8") as handle:
        json.dump(stats, handle, ensure_ascii=False, indent=2)
        handle.write("\n")

    print(f"Estadisticas actualizadas desde {source.name}")
    print(f"Jugadores procesados: {len(players)}")


if __name__ == "__main__":
    main()
