"""Find papers on arXiv, check that their DOI is real, and read their text.

Only a paper whose DOI resolves at Crossref (journals) or DataCite (arXiv's own DOIs) with the same title goes on.
There is no other way in, so nothing from Wikipedia can be a source.
"""

from __future__ import annotations

import html
import http.client
import json
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ElementTree
from html.parser import HTMLParser

AGENT = "problems-of-life-harness/1.0 (+https://problemsoflife.xyz)"
# The four fields of team#100, as arXiv categories.
FIELDS = {
    "physics": ["physics.flu-dyn", "physics.optics", "physics.app-ph", "physics.class-ph", "cond-mat.soft",
                "cond-mat.mtrl-sci", "cond-mat.supr-con", "physics.plasm-ph", "physics.geo-ph"],
    "astrophysics": ["astro-ph.SR", "astro-ph.EP", "astro-ph.HE", "astro-ph.GA", "astro-ph.CO"],
    "nuclear": ["nucl-ex", "nucl-th"],
    "quantum": ["quant-ph", "physics.atom-ph", "cond-mat.quant-gas", "cond-mat.mes-hall"],
}
MAX_TEXT = 90_000
ATOM, ARXIV = "{http://www.w3.org/2005/Atom}", "{http://arxiv.org/schemas/atom}"
# A number with a unit after it: papers that measure something have many in the abstract.
MEASURED = re.compile(r"\d(?:\.\d+)?\s*(?:\\?[,~]|\$)?\s*(?:[kMGTmunpf]?(?:eV|Hz|K|Pa|W|T|m|s|g|V|A|J|N|pc|yr|bar|rad)\b|\\,?\\?(?:mathrm|rm|text)|M_)")
# Papers about software and models of data seldom hold a claim about nature.
SOFTWARE = re.compile(r"\b(machine learning|neural|generative|language model|software|pipeline|benchmark|algorithm|dataset|"
                      r"framework|open-source|qubo|solver)", re.I)
_arxiv_turn, _arxiv_last = threading.Lock(), [0.0]


class NoSource(RuntimeError):
    """The paper has no DOI that resolves to it, or its text cannot be read."""


def get(url: str, timeout: int = 40, tries: int = 3) -> str:
    """One page as text. arXiv asks for at most one request every three seconds."""
    for attempt in range(tries):
        if "arxiv.org" in url:
            with _arxiv_turn:
                time.sleep(max(0.0, _arxiv_last[0] + 3 - time.monotonic()))
                _arxiv_last[0] = time.monotonic()
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=timeout) as r:
                return r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as error:
            if error.code not in (429, 500, 502, 503, 504) or attempt == tries - 1:
                raise
        except (OSError, http.client.HTTPException) as error:
            if attempt == tries - 1:
                raise ConnectionError(f"{type(error).__name__} from {urllib.parse.urlsplit(url).hostname}") from error
        time.sleep(4 * (attempt + 1))
    raise AssertionError("unreachable")


def read_feed(text: str, field: str) -> list[dict]:
    papers = []
    for entry in ElementTree.fromstring(text).findall(f"{ATOM}entry"):
        arxiv = re.sub(r"v\d+$", "", (entry.findtext(f"{ATOM}id") or "").rsplit("/abs/", 1)[-1])
        journal = " ".join((entry.findtext(f"{ARXIV}doi") or "").split()[:1])
        papers.append({"key": arxiv.replace("/", "-"), "arxiv": arxiv, "field": field,
                       "title": " ".join((entry.findtext(f"{ATOM}title") or "").split()),
                       "abstract": " ".join((entry.findtext(f"{ATOM}summary") or "").split()),
                       "category": (entry.find(f"{ARXIV}primary_category").get("term")
                                    if entry.find(f"{ARXIV}primary_category") is not None else ""),
                       "year": (entry.findtext(f"{ATOM}published") or "")[:4], "journal_doi": journal})
    return [p for p in papers if p["arxiv"]]


def worth(paper: dict) -> int:
    """A cheap guess at whether a paper measured something: numbers with units, a journal's DOI, and no software."""
    text = f"{paper['title']} {paper['abstract']}"
    return min(6, len(MEASURED.findall(text))) + 3 * bool(paper["journal_doi"]) - 4 * bool(SOFTWARE.search(text))


PAGE = 400


def find(field: str, most: int, *, skip: set[str] = frozenset(), start: int = 0, query: str = "") -> list[dict]:
    """The `most` best of the newest papers of a field. A paper counts in the field of its first category only. `worth`
    says which are best, out of about ten times as many."""
    cats = " OR ".join(f"cat:{c}" for c in FIELDS[field])
    search = f"({cats})" + (f" AND all:{json.dumps(query)}" if query else "")
    found, want = {}, max(100, most * 10)
    for offset in range(start, start + want, PAGE):
        page = read_feed(get("https://export.arxiv.org/api/query?" + urllib.parse.urlencode({
            "search_query": search, "start": offset, "max_results": min(PAGE, start + want - offset),
            "sortBy": "submittedDate", "sortOrder": "descending"})), field)
        if not page:
            break
        found |= {p["key"]: p for p in page if p["key"] not in skip and p["category"] in FIELDS[field]}
    return sorted(found.values(), key=worth, reverse=True)[:most]


def words(text: str) -> set[str]:
    return set(re.findall(r"[a-z0-9]+", re.sub(r"<[^>]+>|\\[a-zA-Z]+|\$", " ", html.unescape(text)).lower()))


def alike(a: str, b: str) -> float:
    """How many of the words of two titles they share, 0 to 1."""
    a, b = words(a), words(b)
    return len(a & b) / len(a | b) if a and b else 0.0


def registered(doi: str, registry: str, fetch=get) -> dict | None:
    """What Crossref or DataCite has for a DOI, or None when it has nothing. Raises OSError when it cannot be asked: that
    says nothing about the DOI, so the paper is tried again later."""
    base = {"Crossref": "https://api.crossref.org/works/", "DataCite": "https://api.datacite.org/dois/"}[registry]
    try:
        data = json.loads(fetch(base + urllib.parse.quote(doi, safe="/")))
        work = data["message"] if registry == "Crossref" else data["data"]["attributes"]
        titles = [t if isinstance(t, str) else t.get("title") or "" for t in work.get("title" if registry == "Crossref" else "titles") or []]
        publisher = work.get("publisher")
    except urllib.error.HTTPError as error:
        if error.code in (400, 404, 410):
            return None
        raise
    except (ValueError, KeyError, TypeError, AttributeError) as error:
        raise ConnectionError(f"{registry} gave an answer that cannot be read: {type(error).__name__}") from None
    return {"doi": doi, "url": f"https://doi.org/{doi}", "registry": registry, "title": " ".join(titles),
            "publisher": publisher.get("name") if isinstance(publisher, dict) else publisher}


def confirm_doi(paper: dict, fetch=get) -> dict:
    """The paper's DOI, from a registry that has the same title for it. The journal's DOI first."""
    tries = [("Crossref", paper["journal_doi"])] if paper.get("journal_doi") else []
    tries += [("DataCite", f"10.48550/arXiv.{paper['arxiv']}")] if paper.get("arxiv") else []
    why = []
    for registry, doi in tries:
        found = registered(doi, registry, fetch)
        if found and alike(found["title"], paper["title"]) >= 0.6:
            return found
        why.append(f"{doi}: {registry} has {'another title' if found else 'nothing'}")
    raise NoSource("No DOI could be confirmed. " + "; ".join(why))


def confirm_link(url: str, fetch=get) -> dict:
    """The source that a finished text cites. There is no title to compare, so a person does that on the review page."""
    doi = url.split("doi.org/", 1)[-1]
    for registry in ("DataCite",) if doi.lower().startswith("10.48550/") else ("Crossref", "DataCite"):
        found = registered(doi, registry, fetch)
        if found:
            return found
    raise NoSource(f"No registry has the DOI {doi}.")


DROPPED = {"ltx_bibliography", "ltx_authors", "ltx_acknowledgements"}


class _Text(HTMLParser):
    """The text of an arXiv HTML page: formulas as their LaTeX, and no references, menus or scripts. The authors' names,
    addresses and emails are left out too: no claim needs them, so they are not sent to a model."""

    BLOCK = {"p", "div", "section", "h1", "h2", "h3", "h4", "h5", "h6", "li", "tr", "figcaption", "br"}
    SKIPPED = {"math", "script", "style", "nav", "header", "footer", "button"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        # The tag that is being skipped and how many of it are open. Only that tag is counted, so an element inside that
        # is never closed (a bare <li>) cannot swallow the rest of the page.
        self.out, self.skip, self.open, self.inside = [], None, 0, 0

    def handle_starttag(self, tag, attrs):
        if self.skip is not None:
            self.open += tag == self.skip
            return
        if tag == "article":
            self.inside += 1
        if tag in self.BLOCK:
            self.out.append("\n")
        elif tag in ("td", "th"):
            self.out.append(" | ")
        attrs = dict(attrs)
        if tag == "math" and self.inside:
            self.out.append(f" {attrs.get('alttext') or ''} ")
        if tag in self.SKIPPED or DROPPED & set((attrs.get("class") or "").split()):
            self.skip, self.open = tag, 1

    def handle_startendtag(self, tag, attrs):
        if tag == "br" and self.skip is None:
            self.out.append("\n")

    def handle_endtag(self, tag):
        if self.skip is not None:
            self.open -= tag == self.skip
            if not self.open:
                self.skip = None
        elif tag == "article":
            self.inside -= 1

    def handle_data(self, data):
        if self.skip is None and self.inside > 0:
            self.out.append(data)


def text_of(page: str) -> str:
    parser = _Text()
    parser.feed(page)
    lines = (" ".join(line.split()) for line in "".join(parser.out).splitlines())
    return "\n".join(line for line in lines if line)


def read(paper: dict, fetch=get) -> str:
    """The paper's full text from arXiv's HTML, or its abstract when there is no HTML."""
    try:
        text = text_of(fetch(f"https://arxiv.org/html/{paper['arxiv']}"))
    except urllib.error.HTTPError as error:
        if error.code != 404:  # arXiv is busy or down: try the paper again later, and do not settle for the abstract
            raise
        text = ""
    if len(text) < 3000:
        text = paper.get("abstract", "")
    if len(text) < 200:
        raise NoSource("The paper's text could not be read.")
    return text[:MAX_TEXT]
