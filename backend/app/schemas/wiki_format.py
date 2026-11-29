"""Request and response models for a story's wiki format."""

from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

SLUG_RE = re.compile(r"^[a-z][a-z0-9_]{0,31}$")


def slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", value.strip().lower()).strip("_")[:32]
    if not slug:
        return "type"
    return slug if slug[0].isalpha() else f"type_{slug}"[:32]


class WikiSectionFlags(BaseModel):
    model_config = ConfigDict(extra="ignore")

    summary: bool = True
    facts: bool = True
    relationships: bool = True
    aliases: bool = True
    appearances: bool = True
    threads: bool = True


class WikiFieldDefinition(BaseModel):
    model_config = ConfigDict(extra="ignore")

    key: str = Field(min_length=1, max_length=32)
    label: str = Field(min_length=1, max_length=80)
    hint: str = Field(default="", max_length=200)

    @field_validator("key", mode="before")
    @classmethod
    def normalise_key(cls, value: object) -> str:
        return slugify(str(value or ""))

    @field_validator("key")
    @classmethod
    def valid_key(cls, value: str) -> str:
        if not SLUG_RE.match(value):
            raise ValueError("Field keys must be lowercase letters, numbers, or underscores.")
        return value

    @field_validator("label", mode="before")
    @classmethod
    def clean_label(cls, value: object) -> str:
        return str(value or "").strip()


class WikiFieldGroup(BaseModel):
    """A named headline on the page, with fields listed underneath."""

    model_config = ConfigDict(extra="ignore")

    key: str = Field(min_length=1, max_length=32)
    label: str = Field(min_length=1, max_length=80)
    hint: str = Field(default="", max_length=200)
    fields: list[WikiFieldDefinition] = Field(default_factory=list, max_length=40)

    @field_validator("key", mode="before")
    @classmethod
    def normalise_key(cls, value: object) -> str:
        return slugify(str(value or ""))

    @field_validator("key")
    @classmethod
    def valid_key(cls, value: str) -> str:
        if not SLUG_RE.match(value):
            raise ValueError("Section keys must be lowercase letters, numbers, or underscores.")
        return value

    @field_validator("label", mode="before")
    @classmethod
    def clean_label(cls, value: object) -> str:
        return str(value or "").strip()

    @field_validator("hint", mode="before")
    @classmethod
    def clean_hint(cls, value: object) -> str:
        return str(value or "").strip()


class WikiEntryType(BaseModel):
    model_config = ConfigDict(extra="ignore")

    key: str = Field(min_length=1, max_length=32)
    label: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=300)
    sections: WikiSectionFlags = Field(default_factory=WikiSectionFlags)
    groups: list[WikiFieldGroup] = Field(default_factory=list, max_length=20)
    # Older saved formats used one flat field list. It is migrated into a
    # Profile group on read and never serialized back.
    fields: list[WikiFieldDefinition] = Field(default_factory=list, max_length=80, exclude=True)

    @field_validator("key", mode="before")
    @classmethod
    def normalise_key(cls, value: object) -> str:
        return slugify(str(value or ""))

    @field_validator("key")
    @classmethod
    def valid_key(cls, value: str) -> str:
        if not SLUG_RE.match(value):
            raise ValueError("Type keys must be lowercase letters, numbers, or underscores.")
        return value

    @field_validator("label", mode="before")
    @classmethod
    def clean_label(cls, value: object) -> str:
        return str(value or "").strip()

    @field_validator("description", mode="before")
    @classmethod
    def clean_description(cls, value: object) -> str:
        return str(value or "").strip()

    @model_validator(mode="after")
    def normalise_groups(self) -> WikiEntryType:
        if self.fields:
            used = {item.key for item in self.groups}
            group_key = "profile"
            suffix = 2
            while group_key in used:
                group_key = f"profile_{suffix}"
                suffix += 1
            self.groups.append(
                WikiFieldGroup(key=group_key, label="Profile", fields=self.fields)
            )
            self.fields = []
        if len(self.groups) > 20:
            raise ValueError("A type can have at most 20 sections.")
        seen_groups: set[str] = set()
        seen_fields: set[str] = set()
        for group in self.groups:
            if group.key in seen_groups:
                raise ValueError(f"Duplicate section key: {group.key}")
            seen_groups.add(group.key)
            for item in group.fields:
                if item.key in seen_fields:
                    raise ValueError(f"Duplicate field key: {item.key}")
                seen_fields.add(item.key)
        if len(seen_fields) > 80:
            raise ValueError("A type can have at most 80 fields.")
        return self


class WikiFormat(BaseModel):
    model_config = ConfigDict(extra="ignore")

    version: Literal[1] = 1
    types: list[WikiEntryType] = Field(min_length=1, max_length=40)

    @model_validator(mode="after")
    def unique_types(self) -> WikiFormat:
        seen: set[str] = set()
        for item in self.types:
            if item.key in seen:
                raise ValueError(f"Duplicate type key: {item.key}")
            seen.add(item.key)
        return self


class WikiFormatOut(WikiFormat):
    pass
