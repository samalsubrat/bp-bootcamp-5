"""Generates the Treasure Delve dashboards.

    python make_dashboard.py grafana/dashboards/treasure-delve.json            # local, provisioned
    python make_dashboard.py treasure-delve-grafana-cloud.json --cloud         # Grafana Cloud import
"""
import json
import sys

# Local (provisioned) dashboards use the fixed data source UID; the cloud copy is for Grafana's import
# screen, which replaces ${DS_LOKI} with the Loki data source chosen there (e.g. grafanacloud-*-logs).
CLOUD = "--cloud" in sys.argv
DS = {"type": "loki", "uid": "${DS_LOKI}" if CLOUD else "td-loki"}
J = '{job="academy-w5-actions"}'


def sel(extract, filters):
    """Log selector + json extraction of only the named fields (keeps series labels small)."""
    ex = ", ".join(f'{k}="{v}"' for k, v in extract.items())
    return f'{J} | json {ex} | {filters}'


def count(extract, filters, window="[$__range]", by=None):
    inner = f'count_over_time({sel(extract, filters)} {window})'
    return f'sum by ({by}) ({inner})' if by else f'sum({inner})'


pid = 0


def panel(kind, title, x, y, w, h, targets, **extra):
    global pid
    pid += 1
    p = {"id": pid, "type": kind, "title": title, "datasource": DS,
         "gridPos": {"x": x, "y": y, "w": w, "h": h}, "targets": targets}
    p.update(extra)
    return p


def target(expr, instant=False, legend=None, ref="A"):
    t = {"refId": ref, "datasource": DS, "expr": expr, "queryType": "instant" if instant else "range"}
    if legend:
        t["legendFormat"] = legend
    return t


def stat(title, x, expr, color, unit="short", decimals=0, description=""):
    return panel("stat", title, x, 0, 3, 4, [target(expr, instant=True)], description=description,
                 fieldConfig={"defaults": {"unit": unit, "decimals": decimals, "noValue": "0",
                                           "color": {"mode": "fixed", "fixedColor": color}},
                              "overrides": []},
                 options={"colorMode": "value", "graphMode": "none", "textMode": "value", "justifyMode": "center",
                          "reduceOptions": {"calcs": ["lastNotNull"], "fields": "", "values": False}})


ACTION = 'n="game.action"'
panels = [
    stat("Games started", 0, count({"n": "name"}, 'n="game.session"'), "#4fd1c5"),
    stat("Moves played", 3, count({"n": "name", "o": "outcome"}, f'{ACTION} | o="accepted"'), "#60a5fa"),
    stat("Wins", 6, count({"n": "name", "g": "gameStatus"}, f'{ACTION} | g="won"'), "#34d399"),
    stat("Win rate", 9,
         f'{count({"n": "name", "g": "gameStatus"}, f"{ACTION} | g=`won`")} / '
         f'{count({"n": "name", "g": "gameStatus"}, f"{ACTION} | g=~`won|lost`")}',
         "#f5c451", unit="percentunit", decimals=0, description="Won games / finished games (won or lost)"),
    stat("Wall bumps", 12, count({"n": "name", "c": "code"}, f'{ACTION} | c="ILLEGAL_ACTION"'), "#fb923c",
         description="Moves the server rejected with ILLEGAL_ACTION (wall or edge)"),
    stat("Hints asked", 15, count({"n": "name"}, 'n="game.hint"'), "#c084fc"),
    stat("Scores posted", 18, count({"n": "name"}, 'n="game.score"'), "#f5c451",
         description="Verified daily scores (the server reads moves from the stored session)"),
    stat("p95 latency", 21,
         f'quantile_over_time(0.95, {sel({"n": "name", "d": "spanDurationMs"}, ACTION)} | unwrap d | __error__="" [$__range]) by (job)',
         "#fb7185", unit="ms", decimals=1, description="95th percentile of the game.action span, end to end in the API"),

    panel("timeseries", "Moves per minute", 0, 4, 12, 8,
          [target(count({"n": "name", "o": "outcome"}, ACTION, "[1m]", by="o"), legend="{{o}}")],
          description="Every POST /actions, split by the server's decision",
          fieldConfig={"defaults": {"custom": {"drawStyle": "bars", "fillOpacity": 70, "stacking": {"mode": "normal"},
                                               "lineWidth": 0}, "unit": "short"},
                       "overrides": [
                           {"matcher": {"id": "byName", "options": "accepted"},
                            "properties": [{"id": "color", "value": {"mode": "fixed", "fixedColor": "#34d399"}}]},
                           {"matcher": {"id": "byName", "options": "rejected"},
                            "properties": [{"id": "color", "value": {"mode": "fixed", "fixedColor": "#fb7185"}}]}]},
          options={"legend": {"displayMode": "list", "placement": "bottom"}, "tooltip": {"mode": "multi"}}),
    panel("timeseries", "Move latency (ms)", 12, 4, 12, 8,
          [target(f'quantile_over_time(0.5, {sel({"n": "name", "d": "spanDurationMs"}, ACTION)} | unwrap d | __error__="" [1m]) by (job)',
                  legend="p50", ref="A"),
           target(f'quantile_over_time(0.95, {sel({"n": "name", "d": "spanDurationMs"}, ACTION)} | unwrap d | __error__="" [1m]) by (job)',
                  legend="p95", ref="B")],
          description="Rules + SQLite save + response, per move",
          fieldConfig={"defaults": {"unit": "ms", "custom": {"lineWidth": 2, "fillOpacity": 12, "showPoints": "always",
                                                            "pointSize": 4}},
                       "overrides": [
                           {"matcher": {"id": "byName", "options": "p50"},
                            "properties": [{"id": "color", "value": {"mode": "fixed", "fixedColor": "#4fd1c5"}}]},
                           {"matcher": {"id": "byName", "options": "p95"},
                            "properties": [{"id": "color", "value": {"mode": "fixed", "fixedColor": "#f5c451"}}]}]},
          options={"legend": {"displayMode": "list", "placement": "bottom"}, "tooltip": {"mode": "multi"}}),

    panel("piechart", "Games by mode", 0, 12, 6, 8,
          [target(count({"n": "name", "k": "boardKind"}, 'n="game.session"', "[$__auto]", by="k"), legend="{{k}}")],
          options={"pieType": "donut", "legend": {"displayMode": "table", "placement": "right", "values": ["value"]},
                   "reduceOptions": {"calcs": ["sum"], "fields": "", "values": False}}),
    panel("bargauge", "Results by mode", 6, 12, 6, 8,
          [target(count({"n": "name", "g": "gameStatus", "k": "boardKind"}, f'{ACTION} | g=~"won|lost"', "[$__auto]", by="k, g"),
                  legend="{{k}} · {{g}}")],
          fieldConfig={"defaults": {"color": {"mode": "palette-classic"}, "min": 0}, "overrides": []},
          options={"orientation": "horizontal", "displayMode": "gradient", "showUnfilled": True,
                   "reduceOptions": {"calcs": ["sum"], "fields": "", "values": False}}),
    panel("piechart", "Which way do players go?", 12, 12, 6, 8,
          [target(count({"n": "name", "dir": "direction", "o": "outcome"}, f'{ACTION} | o="accepted"', "[$__auto]", by="dir"),
                  legend="{{dir}}")],
          options={"pieType": "pie", "legend": {"displayMode": "table", "placement": "right", "values": ["percent"]},
                   "reduceOptions": {"calcs": ["sum"], "fields": "", "values": False}}),
    panel("bargauge", "Rejections by code", 18, 12, 6, 8,
          [target(count({"n": "name", "c": "code", "s": "status"}, f'{ACTION} | s >= 400', "[$__auto]", by="s, c"),
                  legend="{{s}} {{c}}")],
          description="409 ILLEGAL_ACTION / GAME_COMPLETE from the rules, 500 from a failed save",
          fieldConfig={"defaults": {"color": {"mode": "fixed", "fixedColor": "#fb7185"}, "min": 0}, "overrides": []},
          options={"orientation": "horizontal", "displayMode": "basic", "showUnfilled": True,
                   "reduceOptions": {"calcs": ["sum"], "fields": "", "values": False}}),

    panel("logs", "Live event feed", 0, 20, 16, 10,
          [target(f'{J} | json | line_format `{{{{.name}}}}'
                  '{{if .boardKind}} · {{.boardKind}}{{end}}'
                  '{{if .direction}} {{.direction}}{{end}}'
                  '{{if .outcome}} → {{.outcome}}{{end}}'
                  '{{if .code}} {{.code}}{{end}}'
                  '{{if .gameStatus}} [{{.gameStatus}}]{{end}}'
                  '{{if .source}} source={{.source}}{{end}}'
                  '{{if .rank}} rank #{{.rank}} ({{.movesUsed}} moves, par {{.par}}){{end}}'
                  ' · {{.spanDurationMs}} ms · {{.requestId}}`')],
          description="Every game event as the collector delivered it to Loki (newest first)",
          options={"showTime": True, "wrapLogMessage": True, "sortOrder": "Descending", "enableLogDetails": True,
                   "dedupStrategy": "none", "prettifyLogMessage": False}),
    panel("piechart", "Hints by source", 16, 20, 8, 10,
          [target(count({"n": "name", "src": "source"}, 'n="game.hint"', "[$__auto]", by="src"), legend="{{src}}")],
          description="model = simulated model answer passed the gate; fallback = gate rejected it; unavailable = 503",
          options={"pieType": "donut", "legend": {"displayMode": "table", "placement": "bottom", "values": ["value"]},
                   "reduceOptions": {"calcs": ["sum"], "fields": "", "values": False}}),

] + ([] if CLOUD else [  # externally shared dashboards cannot use variables, so the cloud copy drops this one
    panel("logs", "Request lookup: paste a request ID from the page's error box", 0, 30, 24, 8,
          [target(f'{J} |= "$request_id"')],
          options={"showTime": True, "wrapLogMessage": True, "sortOrder": "Descending", "enableLogDetails": True,
                   "prettifyLogMessage": True}),
])

dashboard = {
    "uid": "treasure-delve",
    "title": "Treasure Delve · Live game",
    "tags": ["treasure-delve", "game"],
    "timezone": "browser",
    "schemaVersion": 39,
    "version": 1,
    "editable": True,
    "graphTooltip": 1,
    "refresh": "5s",
    "time": {"from": "now-15m", "to": "now"},
    "timepicker": {"refresh_intervals": ["5s", "10s", "30s", "1m"]},
    "templating": {"list": [] if CLOUD else [{"type": "textbox", "name": "request_id", "label": "Request ID",
                                              "query": "", "current": {"text": "", "value": ""}, "hide": 0}]},
    "annotations": {"list": []},
    "panels": panels,
}

if CLOUD:
    dashboard["__inputs"] = [{"name": "DS_LOKI", "label": "Loki", "description": "Logs data source that receives the game spans",
                              "type": "datasource", "pluginId": "loki", "pluginName": "Loki"}]
    dashboard["__requires"] = [{"type": "datasource", "id": "loki", "name": "Loki", "version": "1.0.0"}]
    dashboard["id"] = None

with open(sys.argv[1], "w", encoding="utf-8", newline="\n") as fh:
    json.dump(dashboard, fh, indent=2, ensure_ascii=False)
    fh.write("\n")
print(f"{len(panels)} panels")
