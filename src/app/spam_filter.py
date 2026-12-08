"""Score likely bulk advertising using only headers in one browse response."""

from __future__ import annotations

import re
import unicodedata
from typing import Any


_MAX_SUBJECT = 512
_MAX_POSTER = 192
_MAX_TRACKED_HEADERS = 2000
_BURST_WINDOW = 128
_BURST_POSTS = 4

_PROMOTION = re.compile(
    r"\b(?:(?P<action>click here|sign up now|subscribe now|register now|"
    r"claim your|redeem your|visit (?:our|my) (?:site|website)|"
    r"join (?:now|today)|order (?:now|today)|get started today)|"
    r"(?P<offer>limited[ -]time offer|exclusive offer|sponsored offer|special promotion|"
    r"free (?:trial|gift cards?|credits?|subscription)|"
    r"guaranteed (?:profits?|returns?|income)|"
    r"make money (?:fast|online)|risk[ -]free (?:trial|investment)))\b"
)
_HOST_LABEL = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
_DOMAIN = re.compile(
    rf"(?<![\w.@/-])(?:(?:https?://|www\.)(?:{_HOST_LABEL}\.){{1,5}}[a-z]{{2,24}}"
    rf"|(?:{_HOST_LABEL}\.){{1,5}}(?:com|net|org|biz|info|click|shop|online|site|"
    r"store|top|xyz|invalid|test))"
    r"(?![\w@-]|\.[\w-])"
)
_DISCUSSION = re.compile(
    r"^(?:(?:re|fw|fwd|psa)\s*:|(?:spam report|scam warning|question about)\b)"
)
_QUOTED = re.compile(r'"[^"]*"|“[^”]*”')
_NUMBERS = re.compile(r"\d+")


def _normalized(value: str, limit: int) -> str:
    return " ".join(unicodedata.normalize("NFKC", value[:limit]).casefold().split())[:limit]


def _subject_evidence(head: str) -> tuple[int, str] | None:
    subject = _normalized(head, _MAX_SUBJECT)
    if " " not in subject or _DISCUSSION.match(subject):
        return None
    # Quoted filenames and quoted excerpts are common in legitimate posts.
    text = _QUOTED.sub(" ", subject) if '"' in subject or "“" in subject else subject
    promotion = _PROMOTION.search(text)
    if not promotion:
        return None
    domain = _DOMAIN.search(text)
    if not domain:
        return None
    score = 1 + any(match.lastgroup != promotion.lastgroup
                    for match in _PROMOTION.finditer(text, promotion.end()))
    # Normalize numeric variants around the domain while keeping its identity.
    template = _NUMBERS.sub("#", text[:domain.start()]) + domain[0] + _NUMBERS.sub("#", text[domain.end():])
    return score, template


def annotate_spam_scores(articles: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Return the same records and order, adding spam_score only to candidates.

    Score 1 requires a promotional phrase and a subject domain. A second
    promotional signal or a corroborated burst raises confidence to 2. Score 3
    requires both. Burst evidence lives only for this call and never scores a
    header without explicit promotional evidence.
    """
    result = articles
    bursts: dict[tuple[str, str, int], list[int]] = {}
    subject_evidence: dict[str, tuple[int, str]] = {}
    tracked = 0
    for index, article in enumerate(articles):
        if not isinstance(article, dict):
            continue
        subject = article.get("subject")
        if not isinstance(subject, str):
            continue
        head = subject[:_MAX_SUBJECT]
        if "." not in head and head.isascii():
            continue
        refs = article.get("references")
        if isinstance(refs, str) and refs.startswith("<"):
            continue
        evidence = subject_evidence.get(head)
        if evidence is None:
            evidence = _subject_evidence(head)
            if evidence is None:
                continue
            if len(subject_evidence) < _MAX_TRACKED_HEADERS:
                subject_evidence[head] = evidence
        score, template = evidence
        if result is articles:
            result = articles.copy()
        result[index] = {**article, "spam_score": score}

        sender = article.get("from")
        number = article.get("article")
        size = article.get("bytes")
        parts = article.get("segment_total", 1)
        if (tracked >= _MAX_TRACKED_HEADERS or not isinstance(sender, str) or
                type(number) is not int or not 0 < number < 2**63 or
                type(size) is not int or not 0 < size < 2**63 or
                type(parts) is not int or not 0 < parts < 2**31):
            continue
        poster = _normalized(sender, _MAX_POSTER)
        if not poster:
            continue
        # Count only closely spaced, similarly sized posts of the same
        # multipart shape from the same poster.
        key = (poster, template, parts)
        bursts.setdefault(key, []).append(index)
        tracked += 1

    for positions in bursts.values():
        if len(positions) < _BURST_POSTS:
            continue
        positions.sort(key=lambda index: articles[index]["article"])
        left = 0
        boosted = set()
        for right, index in enumerate(positions):
            number = articles[index]["article"]
            while number - articles[positions[left]]["article"] >= _BURST_WINDOW:
                left += 1
            if right - left + 1 < _BURST_POSTS:
                continue
            size = articles[index]["bytes"]
            peers = [pos for pos in positions[left:right + 1]
                     if abs(articles[pos]["bytes"] - size) <= max(64, min(size, articles[pos]["bytes"]) // 10)]
            if len({articles[pos]["article"] for pos in peers}) >= _BURST_POSTS:
                boosted.update(peers)
        for index in boosted:
            result[index]["spam_score"] += 1
    return result
