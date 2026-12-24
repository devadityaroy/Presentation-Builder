"""Public article extraction and optional narrative planning."""

from html.parser import HTMLParser
import socket, ssl, ipaddress, http.client
from urllib.parse import urlsplit, urlunsplit, quote
from .inference import Ollama
from pydantic import BaseModel, Field
from typing import Literal
from .plan import slide


class Reader(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.active = False

    def handle_starttag(self, tag, attrs):
        if tag in (
            "p",
            "h1",
            "h2",
            "h3",
            "h4",
            "h5",
            "h6",
            "li",
            "th",
            "td",
            "caption",
            "figcaption",
            "blockquote",
        ):
            self.parts.append("\n")
            self.active = True

    def handle_endtag(self, tag):
        if tag in (
            "p",
            "h1",
            "h2",
            "h3",
            "h4",
            "h5",
            "h6",
            "li",
            "th",
            "td",
            "caption",
            "figcaption",
            "blockquote",
        ):
            self.active = False

    def handle_data(self, data):
        if self.active:
            self.parts.append(data)


def article(url):
    u = urlsplit(url)
    if (
        u.scheme != "https"
        or not u.hostname
        or u.port not in (443, None)
        or u.username
        or u.password
        or len(url) > 2048
    ):
        raise ValueError()
    host = u.hostname.encode("idna").decode("ascii")
    ips = [x[4][0] for x in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)]
    for addr in ips:
        ip = ipaddress.ip_address(addr)
        if not ip.is_global or ip.is_multicast or ip.is_reserved:
            raise ValueError()
    # Connect to the validated address, keep the requested hostname for TLS and Host.
    ctx = ssl.create_default_context()
    conn = http.client.HTTPSConnection(host, timeout=8, context=ctx)
    try:
        with socket.create_connection((ips[0], 443), timeout=8) as sock:
            conn.sock = ctx.wrap_socket(sock, server_hostname=host)
            target = quote(
                urlunsplit(("", "", u.path or "/", u.query, "")), safe="/?=&%+:;"
            )
            conn.request(
                "GET",
                target,
                headers={"Accept": "text/html", "User-Agent": "AutoDeck/1.0"},
            )
            res = conn.getresponse()
            if res.status != 200 or res.headers.get_content_type() != "text/html":
                raise ValueError()
            reader = Reader()
            page = res.read(2000001)
            if len(page) > 2000000:
                raise ValueError("Article is over 2 MB")
            reader.feed(page.decode("utf8", "replace"))
            text = "".join(reader.parts).strip()
            if not text:
                raise ValueError()
            return text
    finally:
        conn.close()


class Idea(BaseModel):
    title: str = Field(min_length=1, max_length=78)
    type: Literal["image", "text", "comparison", "diagram", "conclusion"]
    message: str = Field(max_length=220)
    bullets: list[str] = Field(max_length=4)
    notes: str


class Draft(BaseModel):
    slides: list[Idea] = Field(min_length=1, max_length=15)


def write_ideas(text, instruction, count):
    model = Ollama()
    try:
        model.require()
        draft = model.ask(
            Draft,
            "Edit supplied slide copy. Use only the original evidence. No invented details. Use one idea per slide.",
            dict(text=text, instruction=instruction, count=count),
        )
        return [
            dict(
                slide(v.type, v.title, msg=v.message, bullets=v.bullets),
                notes=v.notes,
                ai=True,
            )
            for v in draft.slides[:count]
        ]
    finally:
        model.close()
