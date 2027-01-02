from __future__ import annotations

import json
import os
import time
from pathlib import Path


def project_root() -> Path:
    return Path(__file__).resolve().parent


def credentials_path() -> Path:
    custom = os.environ.get("SCRAPER_CREDENTIALS_FILE")
    return Path(custom) if custom else project_root() / "credentials.json"


def load_credentials(brand_key: str) -> dict:
    path = credentials_path()
    if not path.exists():
        return {}
    try:
        from secure_storage import load_secure
        data = load_secure(path, migrate=True)
        value = data.get(brand_key, {})
        return value if isinstance(value, dict) else {}
    except Exception:
        return {}


def configure_fast_chrome(options) -> None:
    """Conservative speed tweaks that do not change page JavaScript behaviour."""
    try:
        options.page_load_strategy = "eager"
    except Exception:
        pass
    try:
        options.add_experimental_option(
            "prefs",
            {
                "profile.managed_default_content_settings.images": 2,
                "profile.default_content_setting_values.notifications": 2,
            },
        )
    except Exception:
        pass


def try_auto_login(driver, brand_key: str) -> bool:
    """Best-effort generic login using locally stored credentials.

    If a supplier uses unusual fields or SSO this safely returns False, leaving the
    browser open for manual login. Credentials are sent to the supplier login form.
    """
    creds = load_credentials(brand_key)
    username = str(creds.get("username", "")).strip()
    password = str(creds.get("password", ""))
    if not username or not password:
        return False

    try:
        from selenium.webdriver.common.by import By
    except Exception:
        return False

    user_selectors = [
        (By.CSS_SELECTOR, 'input[type="email"]'),
        (By.CSS_SELECTOR, 'input[name*="email" i]'),
        (By.CSS_SELECTOR, 'input[name*="user" i]'),
        (By.CSS_SELECTOR, 'input[id*="email" i]'),
        (By.CSS_SELECTOR, 'input[id*="user" i]'),
        (By.CSS_SELECTOR, 'input[type="text"]'),
    ]
    pass_selectors = [
        (By.CSS_SELECTOR, 'input[type="password"]'),
        (By.CSS_SELECTOR, 'input[name*="pass" i]'),
        (By.CSS_SELECTOR, 'input[id*="pass" i]'),
    ]

    def first_visible(selectors):
        for by, selector in selectors:
            try:
                for el in driver.find_elements(by, selector):
                    if el.is_displayed() and el.is_enabled():
                        return el
            except Exception:
                continue
        return None

    try:
        user_el = first_visible(user_selectors)
        pass_el = first_visible(pass_selectors)
        if not user_el or not pass_el:
            return False
        user_el.clear(); user_el.send_keys(username)
        pass_el.clear(); pass_el.send_keys(password)

        buttons = [
            (By.CSS_SELECTOR, 'button[type="submit"]'),
            (By.CSS_SELECTOR, 'input[type="submit"]'),
        ]
        btn = first_visible(buttons)
        if btn:
            btn.click()
        else:
            pass_el.submit()
        time.sleep(2)
        return True
    except Exception:
        return False
