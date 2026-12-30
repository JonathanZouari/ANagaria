"""What the customer plans to keep in the wardrobe: item types, amounts and the schema stored with the design.

Amounts are ranges (few / mid / many); the numbers behind them and the space each item takes are rules
(constraints.storage), edited by the admin. Only facts that shape the interior are fixed here."""
from typing import Literal, NamedTuple

from pydantic import BaseModel, ConfigDict, Field, model_validator

Place = Literal["hang", "fold"]
Level = Literal["few", "mid", "many"]
Reserve = Literal["none", "some", "much"]
ItemKey = Literal["shirts", "trousers", "dresses", "coats", "tshirts", "jeans", "sweaters", "underwear", "shoes",
                  "bags", "bedding", "blankets"]


class ItemType(NamedTuple):
    label: str
    places: tuple[Place, ...]  # the first one is the default
    zone: Literal["mid", "low", "high", "drawer"] = "mid"  # where the folded item is comfortable to reach
    long: bool = False         # needs the long hanging height


ITEMS: dict[str, ItemType] = {
    "shirts": ItemType("חולצות", ("hang", "fold")),
    "trousers": ItemType("מכנסיים", ("hang", "fold")),
    "dresses": ItemType("שמלות ארוכות", ("hang",), long=True),
    "coats": ItemType("מעילים", ("hang",), long=True),
    "tshirts": ItemType("חולצות טי", ("fold", "hang")),
    "jeans": ItemType("מכנסי ג'ינס", ("fold", "hang")),
    "sweaters": ItemType("סוודרים", ("fold", "hang")),
    "underwear": ItemType("תחתונים וגרביים", ("fold",), "drawer"),
    "shoes": ItemType("זוגות נעליים", ("fold",), "low"),
    "bags": ItemType("תיקים", ("fold",)),
    "bedding": ItemType("סטים של מצעים", ("fold",), "high"),
    "blankets": ItemType("שמיכות וכריות", ("fold",), "high"),
}


class ContentItem(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    level: Level
    place: Place


class Contents(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    items: dict[ItemKey, ContentItem] = Field(min_length=1)
    reserve: Reserve = "none"

    @model_validator(mode="after")
    def places(self):
        for key, item in self.items.items():
            if item.place not in ITEMS[key].places:
                raise ValueError(f"{key} cannot be stored as {item.place}")
        return self
