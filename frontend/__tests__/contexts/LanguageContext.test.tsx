import { act, render, screen } from "@testing-library/react";

import { LanguageProvider, useLanguage } from "@/contexts/LanguageContext";
import { LOCALE_STORAGE_KEY } from "@/lib/i18n/config";

function Probe() {
  const { locale, setLocale } = useLanguage();
  return (
    <button data-testid="probe" onClick={() => setLocale("en")}>
      {locale}
    </button>
  );
}

// `isHydrated` is internal: it gates the <html lang/dir> side effect, so a
// stamped `lang` proves the flag turned true on the client.
describe("LanguageProvider", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = "";
  });

  it("detects the persisted locale after mount and stamps <html lang>", () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, "pl");
    render(<LanguageProvider><Probe /></LanguageProvider>);
    expect(screen.getByTestId("probe")).toHaveTextContent("pl");
    expect(document.documentElement.lang).toBe("pl");
  });

  it("prefers initialLocale over a persisted preference", () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, "pl");
    render(<LanguageProvider initialLocale="en"><Probe /></LanguageProvider>);
    expect(screen.getByTestId("probe")).toHaveTextContent("en");
    expect(document.documentElement.lang).toBe("en");
  });

  it("setLocale switches the locale and persists it", () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, "pl");
    render(<LanguageProvider><Probe /></LanguageProvider>);
    act(() => screen.getByTestId("probe").click());
    expect(screen.getByTestId("probe")).toHaveTextContent("en");
    expect(document.documentElement.lang).toBe("en");
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe("en");
  });
});
