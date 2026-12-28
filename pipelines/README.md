# pipelines

Python data pipelines (uv). `uv sync`, `uv run pytest`, `uv run ruff check .`

- `nba/`: contract data for the trade machine, plus draft picks (`picks_export.py`) and draft history (`draft_history_export.py`)
- `aco/`: CMS MSSP ACO public use files
- `nfl/`: NFL fourth-down and try decisions from nflverse play-by-play, for Gamecall
- `models/`: the model bake-off (`uv run python -m models.bakeoff`): the trade hub's models against regression, GLM, random forest and XGBoost challengers. Writes `data/nba/model_bakeoff.json`; method and results in `docs/evals/model-bakeoff.md`
