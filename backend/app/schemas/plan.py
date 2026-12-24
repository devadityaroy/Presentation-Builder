from pydantic import BaseModel
from typing import Literal


class Chart(BaseModel):
    type: str
    x_column: str
    y_columns: list[str]
    aggregation: Literal["none"]


class Item(BaseModel):
    slide_type: Literal[
        "title",
        "kpi",
        "bar",
        "line",
        "pie",
        "table",
        "comparison",
        "text",
        "conclusion",
    ]
    title: str
    key_message: str
    chart: Chart
    bullets: list[str]
    speaker_notes: str


class Plan(BaseModel):
    deck_title: str
    slides: list[Item]
