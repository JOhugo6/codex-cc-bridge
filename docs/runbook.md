# Provoz a diagnostika

## Dvě různé kontroly

```powershell
# Pouze Node/MCP handshake a přesná veřejná schémata; bez native CLI/loginu:
npm.cmd --prefix bridge run doctor
npm.cmd --prefix bridge run doctor -- --help
# Výslovný native metadata/preflight, nikdy odeslání úlohy:
npm.cmd --prefix bridge run doctor -- --native --cwd 'C:/Projects/My App' --model opus
```

U instalované kopie použij `node <instalovaný-adresář>/doctor.js`. Aby explicitní
native kontrola odpovídala registraci, nastav stejné `CLAUDE_BRIDGE_COMMAND`,
`CLAUDE_BRIDGE_MODEL` a případné `CLAUDE_BRIDGE_CONFIG_DIR`. Samotné umístění
`doctor.js` nenačte env z MCP registrace.

Výchozí doctor má 10s limit pro initialize i tools/list, plus omezený úklid
transportu. Nespouští auth/preflight/model ani nevytváří konverzaci. Chybná schémata
neprojdou jen proto, že existují správné názvy nástrojů.

`--native` používá stejnou zmrazenou validaci jako runtime: zdroje settings,
verze/help, saved-login auth metadata, validace politik účtu a stabilita
zdrojů. Nativní metadata subprocess má limit 18 s a společný limit stdout/stderr
256 KiB; několik příkazů znamená delší celkový čas. Nevolá launch ani další recheck,
neukládá pending a neposílá zadání. Výstup je omezený na kódy, kanonický model,
verzi/kontrakt, režim profilu a ne-tajné fingerprinty; bez emailu, cest, tokenů,
env hodnot či raw auth JSON. Fingerprinty také zbytečně veřejně nesdílej.

**Úspěch není live credentials / model entitlement důkaz.** Native `auth status`
může při běžném provozu kontaktovat ancillary služby a native metadata příkazy
mohou změnit lokální metadata. Skutečný preflight není air-gap/no-network režim.
Doctor automaticky neopravuje profil, nepřihlašuje, neobnovuje tokeny ani nepouští
smoke. Neznámé přepínače, chybějící hodnoty a relativní `--cwd` odmítá. Nemá veřejné
parametry pro testovací transport/provider/auth.

## Instalace, společné discovery roots a aktualizace

```powershell
.\install.ps1 -Target Claude
# Volitelně jedna instalace i pro Codex:
.\install.ps1 -Target Both
```

`-Target Codex` je kompatibilní default. Claude-only / `-SkipRegister` nepotřebují
Codex CLI; všechny cíle instalátoru potřebují lokální Node, npm.cmd a claude.exe.
Instalátor používá `npm ci --no-audit --no-fund`; nejde o offline ani dry-run akci.
`-SkipRegister` stále zapisuje server/skills a provede neinferenční doctor.

- `-CodexRoot` (default `CODEX_HOME` nebo `~/.codex`) určuje `bridges/claude-bridge`
  a `state/claude-bridge`, také pro Claude-only.
- `-SkillRoot`: Codex discovery, standardně `~/.agents/skills`.
- `-ClaudeSkillRoot`: společné Claude/Claudex discovery, standardně
  `~/.claude/skills` nebo rodičovské `CLAUDE_CONFIG_DIR/skills`.
- `-NativeConfigRoot`: volitelný **existující absolutní NFC root dítěte**.
  Zachová přesný přijatý řetězec; nativní auth namespace může rozlišit i jiný zápis
  stejného adresáře. Nezaměňuj jej s rodičovským rootem.
- `-Model opus`, `-PermissionMode bypassPermissions`, `-AllowedTools @()`,
  `-TimeoutSeconds 900` jsou defaulty. `AllowedTools` nesmí být CLI přepínače.

Sdílená rodičovská user registrace `claude_bridge` vzniká nativním
`claude mcp add-json ... --scope user`; patří do `~/.claude.json`, případně
`CLAUDE_CONFIG_DIR/.claude.json`, **ne do settings.json**. Claude/Claudex potřebují
stejné rodičovské roots. Skill se instaluje jako `claude-peer`, shodné cílové cesty
se deduplikují, bez symlinků. Codex je samostatná volitelná registrace.

Instalátor kontroluje také kolize lokální/projektové Claude registrace. Restartuj
rodiče po změně. Ověření registrace nativním `claude mcp get claude_bridge` může
spouštět kontrolu spojení; není náhradou samostatného souhlasu s instalací.
**Pouhé přesměrování `-CodexRoot`/`-SkillRoot` neizoluje nativní user registraci.**
Instalační test vyžaduje kompletní syntetický home/config/env, ne jen jiné cíle.

Aktualizace mění jen vlastněné soubory a položky. Zálohy jsou v
`.claude-bridge-backup-*` vedle instalačního adresáře; úspěšná aktualizace může
obsahovat `files.json`, chyba `recovery.json`. Nejde o úplnou zálohu uživatelského
profilu. `INSTALL_FILE_COLLISION`, `INSTALL_SKILL_COLLISION`,
`INSTALL_REGISTRATION_COLLISION` znamenají nesoulad vlastnictví: nejdříve porovnej
místní změny, nepřepisuj je naslepo. `INSTALL_CONCURRENT_FILE_CHANGE` /
`INSTALL_CONCURRENT_REGISTRATION_CHANGE` značí změnu během instalace.

`automatic rollback incomplete; preserve the recovery backup` znamená ruční
kontrolu: zachovej backup, current config i spravované soubory. Rollback záměrně
nepřepisuje nerozpoznaný souběžný zápis starým snapshotem. `INSTALL_LOCKED` neřeš
smazáním živého locku. Celý starý `.claude.json`/TOML nikdy nekopíruj přes nový.
Mezi PC nepřenášej credentials, nativní sessions ani absolutní registraci; proveď
místní instalaci a samostatné legitimní přihlášení na každém PC.

## Linux a WSL2

V Linuxu spusť `node install.js --target codex`, `--target claude` nebo
`--target both`. `node install.js --help` vypíše všechny volby. Ve WSL2 použij
linuxový Node, linuxový Claude Code, vlastní přihlášení uvnitř distribuce a
`working_dir` ve formátu `/home/user/project`. Server, skill a stav ulož do
linuxového profilu. Linuxový dohled vyžaduje `/usr/bin/python3` 3.7+ a `/proc`
s údaji o potomcích procesů. Dohled zahrnuje linuxové potomky. Windows procesy
spuštěné přes WSL interop řídí hostitelský systém. Přihlášení spravuje Claude Code.

Před úlohou runtime ověřuje spravované zdroje v `/etc/claude-code`. Ve WSL může
Claude Code načítat i politiku Windows, pokud správce zapnul
[`wslInheritsWindowsSettings`](https://code.claude.com/docs/en/settings-reference#wslinheritswindowssettings).
Pokud bridge přítomnost nebo obsah účinné politiky nedokáže ověřit, preflight
úlohu odmítne. Nástroj `claude_status` pro místní stav zůstává dostupný.

Linuxová kontrola v CI používá ověřenou oficiální binárku **2.1.322 x64** a
syntetické profily na loopbacku. Postup místní kontroly ze zdrojové složky:

```bash
npm --prefix bridge ci --ignore-scripts --no-audit --no-fund
npm --prefix bridge run test:linux:unit
npm --prefix bridge run test:linux:installer
npm --prefix bridge run doctor
mkdir -p .test-output
node bridge/ci/provision-native.js --output "$PWD/.test-output/native-linux-322"
NATIVE_CONTRACT_CLAUDE_EXE="$PWD/.test-output/native-linux-322/claude" \
  npm --prefix bridge run test:linux:native
```

Cílová složka pro binárku musí být nová. Pro kontrolu skutečného přihlášení spusť zvlášť
`npm --prefix bridge run doctor -- --native --cwd /absolutni/cesta`. Pro ověření
dvou živých tahů a obnovy relace použij výslovné
`npm --prefix bridge run smoke -- --live`. Živý test použije uložené přihlášení,
spotřebuje kvótu a zanechá nativní transcript. Podmínky platí i na Windows s
`npm.cmd` a absolutní cestou pro Windows.

### Rozsah ověření z 30. listopadu 2026

- WSL2 x64 s linuxovým Claude Code **2.1.322** a Node **20.20.0 / 24.12.0**.
  Prošly jednotkové a instalační testy, syntetické tahy a obnovení relací přes
  MCP i kontrola politiky Team s lokálním serverem.
- Nativní Windows x64 s Claude Code **2.1.268** a oběma verzemi Node. Prošly
  přímé nativní testy CLI a testy instalačních pomocníků. Místní požadavek
  na podepsané PowerShell skripty zabránil úplné kontrole Windows diagnostiky
  a instalátoru. Diagnostika selhává stejně i na původní revizi.
- Hostované Ubuntu a Windows v GitHub Actions ani živý smoke s uživatelským
  přihlášením v tomto ověření neběžely.

## Konfigurace dítěte

| Proměnná | Význam / výchozí hodnota |
|---|---|
| `CLAUDE_BRIDGE_COMMAND` | Absolutní cesta k nativní binárce. Výchozí hodnota na Windows je `~/.local/bin/claude.exe`. Na Linuxu se `claude` vyhledá v PATH nebo v `~/.local/bin`. |
| `CLAUDE_BRIDGE_STATE_DIR` | Bridge stav; default `$CODEX_HOME/state/claude-bridge` nebo `~/.codex/state/claude-bridge`. |
| `CLAUDE_BRIDGE_CONFIG_DIR` | Pouze explicitní existující profil dítěte. Bez ní standardní `~/.claude`, počáteční child `CLAUDE_CONFIG_DIR` je vynechané. |
| `CLAUDE_BRIDGE_MODEL` | `opus` → `claude-opus-5[1m]`; nezávislé na aliasu/modelu rodiče. |
| `CLAUDE_BRIDGE_TIMEOUT_MS` | 900000; validace 1000–86400000 ms. Instalátor dovoluje 10–86400 s. |
| `CLAUDE_BRIDGE_PERMISSION_MODE` | Legacy hodnoty se validují; úlohy vždy používají `bypassPermissions`. |
| `CLAUDE_BRIDGE_ALLOWED_TOOLS` | Legacy JSON pravidla se validují, ale nepředávají do task launch. |
| `CLAUDE_BRIDGE_DISABLE_TOOLS` | Legacy `0`/`1` se validuje; nástroje vždy zůstávají dostupné. |

Katalog přijímá jen `opus`, `opus[1m]`, `claude-opus-5`, `claude-opus-5[1m]`.
U nové konverzace platí explicitní `claude_turn.model` → bridge env → Opus.
Sonnet/Haiku, GPT/gateway ID, `inherit`, `default`, `opusplan` a jiné hodnoty
odmítne. Žádný automatický provider/model fallback. `[1m]` je context selector;
strukturované usage může uvést základní `claude-opus-5`.

Routing se izoluje jen v dítěti: rodičovské prostředí se nemění. Nativní CLI
používá uložené Pro/Max nebo Team first-party přihlášení, ne přenesené OAuth/API env.
Team používá stávající přihlášení a respektuje ověřené organizační politiky.
Gateway (i vedle uloženého Max), Enterprise/unknown účty a neověřitelné
managed routing zdroje se odmítají, nikoli obcházejí. Ne-NFC filesystem profily,
root konflikty a nepodporovaná nepřímá cesta jsou nepodporované. Bridge nečte
`.credentials.json` ani obsah nativního úložiště přihlašovacích údajů. Globální
`.claude.json` interně načítá pro porovnání chráněné konfigurace, protože stejný
soubor obsahuje i běžně měněné provozní údaje. Jeho obsah může být citlivý;
bridge jej nevypisuje, nekopíruje do profilu ani neukládá do stavu konverzace.

User/project/local settings, CLAUDE.md a skills zůstávají dostupné. Úlohy běží
s `bypassPermissions`, plnými nástroji a nativně nakonfigurovanými MCP/hooks.
Codex-only MCP konfigurace se nepřenáší automaticky. Bridge nezakazuje rekurzivní delegování; existující zámky
souběžných session/profilu zůstávají. Native managed/OS
omezení a explicitní deny pravidla stále platí; kontroluj `permission_denials`.
Pouze metadata diagnostika používá prázdné MCP a vypnuté hooks.

## Team přihlášení a organizační politiky

Team používá uložené `claude.ai` přihlášení ve zvoleném nativním profilu. Bridge
nevyžaduje další login a nekopíruje tokeny. Typ účtu a identita organizace se
ověřují přes nativní `auth status`; Enterprise a neznámé typy se dál odmítají.

Před úlohou musí nativní diagnostika potvrdit načtené remote settings i organizační
policy. Bridge současně vyžaduje čerstvé potvrzení `304 Not Modified` pro obě
existující cache, validuje jejich obsah a kontroluje jejich neměnnost. Nativní
obnovení času souboru `policy-limits.json` při odpovědi 304 je přípustné, pouze
pokud zůstane zachovaná identita, velikost a hash obsahu souboru. Pouhé
`Loaded` ani stará lokální cache tuto kontrolu nesplňují. Řádek remote settings
ve výstupu `doctor` je snímek pořízený před dokončením síťové kontroly: může
ještě hlásit „checking“, i když tentýž proces následně potvrdí obě cache.
Takový výsledek lze přijmout pouze s úplnou čtveřicí úspěšných 304 markerů
ze stejného dokončeného procesu a při zachování kontrol zdrojů. Samotné
„checking“ bez těchto potvrzení se dál odmítá. Restartování diagnostiky kvůli
starému stavovému řádku není potřeba; nový proces by mohl znovu zobrazit stejný snímek.
Diagnostické debug výstupy zůstávají interní a omezené velikostí; veřejný výstup
neobsahuje jejich text, tokeny ani obsah organizačních pravidel.

Nativní Team doctor i běžné Claude relace zapisují do `.claude.json`. Bridge
porovnává význam jeho chráněného obsahu, nikoli čas zápisu nebo identitu tohoto
souboru. Ignoruje jen přesně vyjmenované a typově ověřené provozní údaje, například
počítadla spuštění, historii tipů a projektové metriky poslední relace. Neznámé
položky, účet, organizace, routing, oprávnění, trust, MCP a hodnoty feature cache
zůstávají součástí porovnání. Chráněný otisk se ustaví před prvním nativním
kontrolním příkazem; doctor nesmí do baseline převzít jiné chráněné hodnoty.

Atomická náhrada globálního souboru se stejným chráněným obsahem je přípustná.
Vadný JSON, nadlimitní obsah, symlink nebo změna chráněného obsahu se odmítají.
Obsah i sémantický otisk zůstávají pouze interní. Ostatní zdroje včetně
settings, politik, přihlašovacího souboru a executable zachovávají přísné kontroly.

Kontrola politik se opakuje těsně před spuštěním. Neznámé nebo konfliktní routing,
auth a dynamické policy položky skončí odmítnutím před odesláním zadání. Podporovaná
omezení zůstávají v nativních zdrojích a uplatňuje je Claude; bridge je nepřepisuje
kopií do běžných uživatelských settings.

Jde o ověření aktuálního stavu politik, nikoli o zmrazení serveru. Nový task proces
může po kontrole načíst novější organizační politiku a Claude ji uplatní, včetně
změn, které neuloží do cache. Bridge nezajišťuje atomické propojení serverové
kontroly se startem task procesu.

## Native chyby před spuštěním

| Kód | Bezpečný další postup |
|---|---|
| `NATIVE_PLATFORM`, `NATIVE_COMPATIBILITY` | Ověř podporovaný systém a verzi. Windows vyžaduje stabilní verzi > 2.1.263, Linux přesně 2.1.322. Musí projít také kontrola CLI přepínačů a profilu. |
| `NATIVE_MODEL` | Použij podporovaný katalog; existující model nepřepisuj. |
| `NATIVE_ROOT`, `NATIVE_INPUT` | Ověř absolutní existující root/cwd/executable, NFC a shodný home. Neopravuj namespace normalizací. |
| `NATIVE_SOURCE` | Zkontroluj podporovanost/čitelnost settings, bez zveřejňování jejich obsahu. |
| `NATIVE_CONFLICT`, `NATIVE_POLICY` | Routing/policy není doložená; neodstraňuj managed policy a nezaváděj bypass. |
| `NATIVE_PROFILE_BUSY`, `NATIVE_PROFILE_LOCK` | Tyto chyby patří ke starší implementaci s profilovým zámkem. Nový bridge profil neserializuje; restartuj staré MCP servery a zkontroluj stav případné rozpracované konverzace. |
| `NATIVE_AUTH` | Chybí podporovaná saved first-party metadata účtu Pro, Max nebo Team. Případné legitimní přihlášení je oddělený operátorský krok. |
| `NATIVE_DIAGNOSTIC` | Metadata subprocess selhal nebo překročil limit; uchovej sanitizované důkazy, ne raw auth výstup. |
| `NATIVE_DRIFT` | Změna zdrojů/identity před submission; viz reliability 47. Žádné retry-until-green. |

Chybová odpověď může vedle původního `code` obsahovat bezpečný statický `reason`.
MCP, status uložené chyby i native doctor zachovají pouze povolené důvody, nikoli
cesty, údaje účtu, text nativní diagnostiky nebo obsah politik.

U `NATIVE_CONFLICT` se zachovává také statická kategorie `source`, například
`USER_SETTINGS`, `PROJECT_SETTINGS`, `MANAGED_SETTINGS`, `MANAGED_REGISTRY`,
`POLICY_CACHE` nebo `REMOTE_SETTINGS_CACHE`. Nejde o cestu ani název odmítnuté
položky. Chyba při prvním preflight nevytváří konverzaci: `claude_status` proto
může vrátit `exists:false`; konkrétní důvod je v odpovědi `claude_turn`.
U existující připravené konverzace se konflikt uloží do `last_error`, včetně
odmítnutí před odesláním úlohy, bez změny session, tahu a dokončených requestů.

| `reason` | Význam a další krok |
|---|---|
| `SETTINGS_PROHIBITED_ENV` | V označené kategorii settings je nepovolená env položka. Zkontroluj zamýšlené nastavení lokálně; její název ani hodnotu nevkládej do reportu. |
| `SETTINGS_UNSUPPORTED_FIELD` | Settings obsahují pole mimo ověřené schéma. Ověř kompatibilitu bridge s nativní verzí; neodstraňuj neznámou managed politiku. |
| `SETTINGS_AUTH_HELPER`, `SETTINGS_MODEL_ROUTING`, `SETTINGS_HOOK_POLICY` | Konflikt se týká auth helperu, modelového routingu/fallbacku nebo hook policy. Ověř zamýšlenou konfiguraci v kategorii `source`. |
| `POLICY_CACHE_RESTRICTION` | Nepodporovaný tvar či nebezpečný klíč restrikce, nebo jméno mimo kontrakt starší/neověřené verze. V ověřených 2.1.319/2.1.322 běžné řetězcové jméno s jediným booleovským `allowed` odpovídá nativnímu schématu. Cache zachovej. |
| `POLICY_CACHE_SCHEMA`, `REMOTE_SETTINGS_CACHE_SCHEMA` | Neodpovídá schéma nebo stav příslušné osobní cache. Ověř podporu nativní verze; cache nemaž ani neupravuj kvůli obejití kontroly. |
| `PARENT_ENV_CONFLICT`, `AUTH_PROFILE_CONFLICT` | Konflikt pochází ze zděděného prostředí nebo volby auth profilu/federace; zkontroluj prostředí hostitele bridge. |
| `UNSUPPORTED_AUTH_STORE`, `LEGACY_CONFIG_PRESENT`, `DESCRIPTOR_AUTH_PRESENT` | Je přítomen nepodporovaný auth store, legacy config nebo descriptor fallback. Zachovej zdroj a ověř zamýšlený nativní profil. |
| `POLICY_STATUS`, `POLICY_FAILED` | Nativní stav je nepodporovaný/konfliktní nebo kontrola ohlásila selhání či změnu politik. Ověř stav nativního přihlášení a organizačních politik. |
| `POLICY_UNATTESTED` | Chybí jednoznačné čerstvé potvrzení obou Team cache; samotné „loaded“ ani „checking“ nestačí. |
| `POLICY_CACHE_MISSING` | Chybí existující Team cache; bridge ji automaticky nezakládá. |
| `SAVED_ACCOUNT_CHANGED` | Nynější otisk účtu neodpovídá uložené konverzaci. Ověř zamýšlené přihlášení a organizaci. |
| `SAVED_RUNTIME_CHANGED` | Uložené verzi, executable nebo profilu neodpovídá nynější runtime. |
| `ACCOUNT_CHANGED` | Metadata účtu se změnila přímo během ověřování. |
| `GLOBAL_METADATA_CHANGED`, `CREDENTIAL_METADATA_CHANGED` | Změnil se chráněný obsah globální konfigurace nebo metadata souboru přihlašovacích údajů. Běžné povolené provozní zápisy globálního souboru tuto chybu nevyvolají. |
| `EXECUTABLE_CHANGED`, `SETTINGS_CHANGED`, `SOURCES_CHANGED` | Změnil se executable, nastavení/cache nebo jiný sledovaný zdroj. Ověř změnu; obecný důvod neurčuje konkrétní soubor. |

Claude Code 2.1.293 při `doctor` může přidat nebo odstranit
`cachedGrowthBookFeatures.tengu_misty_aurora` s číselnou hodnotou `0`. Nativní
čtenář používá při absenci stejný default `0` (vypnutý timeout vzdálených žádostí
o oprávnění). Bridge proto tyto dvě podoby porovnává jako shodné. Nenulová či
nečíselná hodnota, ostatní feature flagy a přítomnost samotné cache zůstávají
chráněné. Po aktualizaci bridge restartuj jeho MCP server, aby načetl nový kód;
diagnostika `node doctor.js --native --cwd <původní-pracovní-adresář>` neodesílá úkol.

Metadata subprocessy mají v process env i posledním inline nastavení
`DISABLE_GROWTHBOOK=1`, aby při kontrole samy neobnovovaly chráněnou feature cache
a experimenty. Volba se nepřidává do task env ani task nastavení; přihlášení ze
stejného profilu a čerstvé ověření Team politik zůstávají aktivní. Změna chráněné
cache jiným procesem se dál odmítá před odesláním úkolu.

Běžné osobní preference (`modelSettings` pouze s `effortLevel`, nastavení rozhraní,
agent teams a uložené MCP definice) samy o sobě nejsou konflikt routingu.
Explicitní model bridge má přednost před osobním defaultem. Task launch používá
nativní MCP konfiguraci. Osobní cache `remote-settings.json` / `policy-limits.json`
se kontrolují podle úzkého schématu a zůstávají součástí kontroly změn před spuštěním;
jejich pouhá přítomnost už nezpůsobuje `NATIVE_CONFLICT`. Nepodporované tvary
policy a konfliktní routing se dál odmítají; rozšířený kontrakt ověřených buildů je popsán
níže. Nepodporovaný účet Enterprise nadále vrací `NATIVE_AUTH`.

Pro issue #1 bylo staticky prozkoumáno oficiální
[`@anthropic-ai/claude-code-win32-x64@2.1.319`](https://registry.npmjs.org/@anthropic-ai/claude-code-win32-x64/2.1.319)
bez instalace či spuštění; SHA256 executable je
`2e055732c9d03d22700d9046251a8370b673607bfcc9e4d16a1b0e8fb1345cbd`.
Nativní definice `allow_connector_file_downloads` řídí stahování souborů
z claude.ai konektorů a při chybějící cache či fail-open výsledku vyžaduje odmítnutí.
Bridge připouští pouze přesnou podobu `{ "allowed": boolean }` a ponechává hodnotu
i její vynucení nativnímu procesu.

<a id="issue-2-provozní-kompatibilita-21319"></a>

### Issue #2: ověřené buildy 2.1.319 a 2.1.322

Rozšířený kontrakt byl ověřen samostatně pro oba oficiální Windows x64 buildy:

| Build | SHA256 executable | Velikost |
|---|---|---|
| 2.1.319 | `2e055732c9d03d22700d9046251a8370b673607bfcc9e4d16a1b0e8fb1345cbd` | 344807072 B |
| 2.1.322 | `345996b4bdbae21d817f750fae2f34cbf8d81224a5444c78136091d121beb298` | 346496160 B |

Parsery, čtečky, settings filtry a doctor výstupy se porovnávají podle skutečného
artefaktu. Ověření 2.1.319 samo nepokrývá 2.1.322; samotný restart staršího
bridge jeho verzovaný seznam podpory nerozšíří. Jiné buildy se automaticky
nepovažují za ekvivalentní.

Native 2.1.322 posouvá vlastní profilový migration marker z 14 na 15.
Po upgradu může první metadata průchod dokončit nativní migraci a bridge správně
odmítne změnu chráněného globálního stavu jako `GLOBAL_METADATA_CHANGED`.
Marker ručně nepřepisuj a nevypínej drift kontrolu. Před dalším výslovným
preflight ověř skutečné změny, stejné přihlášení a zachování settings/policy;
samotný očekávaný marker neospravedlňuje jiné změny. Syntetické 322 profily
začínají v doloženém aktuálním formátu, aniž by se měnila produkční ochrana.

`policy-limits.json.restrictions` je v obou ověřených buildech mapa řetězcových
jmen na booleovské restrikce. Nativní parser přijímá i běžná jména, která nejsou
v katalogu deklarovaných funkcí. Původní seznam tří jmen v bridge zaměňoval tento
katalog za schéma cache a chybně odmítal `allow_cobalt_plinth_alkanet`.

Přesný název neztotožňujeme s `allow_cobalt_plinth` ani mu nepřiřazujeme
neprokázanou funkci. Doložený je význam záznamu v kontraktu čtečky: pro dané jméno
použije jeho původní booleovské `allowed`; další nativní pravidla mohou přístup
dále omezit. Nativní čtečky a klasifikace omezujících stavů pracují také se jmény
`enforce_` a `require_`, kde může být omezující hodnota `true`. Bridge proto
hodnoty neinterpretuje jako univerzální povolení, nepřevrací je a nevytváří aliasy.
Celou původní cache ponechá nativnímu Claude k vynucení.

Rozšířené schéma se použije pouze po ověření verze přesně `2.1.319` nebo `2.1.322`.
První průchod kontroluje bezpečný strukturální tvar zdrojů. Poté proběhne
omezené metadata `--version`; ještě před help/auth/doctor a před jakýmkoli
taskem následuje úplná validace podle ověřené verze nad původním source ledgerem.
Jiná verze zachová dosavadní úzký kontrakt. Verzi ani schéma nelze dodat přes
MCP vstup nebo konfigurační proměnnou.

Přijímaný záznam má právě jeden vlastní člen `allowed` s hodnotou typu boolean.
Nadále se odmítají zejména:

- pole, `null`, nebooleovské hodnoty, chybějící či další členy restrikce;
- klíč `__proto__`, který nativní parser zahazuje, takže by se omezení nezachovalo;
- nepodporovaná top-level pole, aktivní compliance taints, monitoring notice
  a nepodporované defaults;
- rozšířené schéma na neověřených verzích, konfliktní routing/auth a změny
  chráněných zdrojů během kontroly.

Všechny původní klíče, hodnoty a bajty souborů zůstávají zachované. Změna
neobnovuje ani nemaže cache, neověřuje její původ pouhým checksumem a nenahrazuje
nativní kontroly podpisů či vazby k účtu. Profil, přihlášení, modelové a routing
piny, Team attestation i kontroly source drift zůstávají aktivní.

V ověřených 2.1.319 a 2.1.322 nativní filtr ignoruje
`CLAUDE_CODE_EVEN_MORE_DANGEROUSLY_SKIP_PERMISSIONS` ve `settings.env`, včetně
malých písmen a hodnot `1`, `0` či prázdného řetězce. Po ověření podporované verze
bridge tento konkrétní neúčinný settings člen přijme beze změny souboru.
Uživatelské settings kvůli tomu není nutné editovat. Ve spouštěcím prostředí
zůstává název odmítaný; bridge jej do něj nepřenáší ani nepřidává mezi bezpečné
env proměnné. Na jiných verzích settings odmítnutí zůstává.
[Oficiální popis](https://code.claude.com/docs/en/permission-modes#turn-off-the-critical-path-removal-prompt-in-bypasspermissions-mode)
rozlišuje launch env a settings env; minimální verze funkce sama nedokládá
shodnou filtraci ve všech pozdějších buildech.

Oba ověřené buildy podporují také běžné uživatelské booleovské nastavení
`skipWorkflowUsageWarning`. Jeho původní hodnota zůstává zachovaná; native ji
používá pro varování o workflow v interaktivních relacích. Nativní
noninteractive větev toto varování nevyžaduje. Bridge hodnotu nevynucuje,
nevytváří pro ni launch pin a nerozšiřuje managed schéma. Jiné typy a neověřené
verze se dál odmítají.

Settings i policy cache musí mít podporovanou syntaxi JSON. Komentáře, trailing
commas, neplatná oddělení členů nebo jiné vadné zdroje se kvůli průchodu
preflight neignorují. Případná oprava uživatelského souboru musí zachovat
zamýšlené hodnoty a omezení; jeho načtení může aktivovat dříve nenačtené hooks.

Doctor v obou ověřených buildech používá osobní výsledek
`Organization policy: not applicable to individual subscription plans`.
Bridge jej přijímá jen pro tyto ověřené verze po ověření podporovaného účtu, s právě
jedním remote a jedním organization řádkem. Neznámý, duplicitní, chybový či
obecný stav „Loaded“ není potvrzením osobní způsobilosti.

Oprava schématu se ověřuje také přes skutečný instalovaný registrovaný MCP.
Handshake, unit testy a skutečné CLI se syntetickým profilem nenahrazují
skutečnou odpověď na původním profilu a přihlášení. Postup:

1. Ověř instalovanou revizi bridge, native executable a shodu registrace,
   zamýšleného profilu a účtu lokálně. Publikuj jen bezpečné verze a výsledky
   shody, nikoli obsah settings, policy, údaje účtu či hash malého policy těla.
2. U souvisejících konverzací nejprve zavolej `claude_status`. `pending` ani
   `uncertain` nemaž, automaticky znovu neodesílej a nenahrazuj novou session.
   První odmítnutý preflight bez konverzace není rozpracovaná úloha.
3. Pro nově požadované technické ověření použij samostatné stabilní
   `conversation_id` a unikátní `request_id`, existující absolutní cwd a žádný
   override modelu/profilu. Zpráva:
   `Do not use tools or read or modify files. Reply exactly ISSUE2_READONLY_OK.`
4. Ověř skutečnou odpověď, runtime verzi a původní identitu/profil. Přesně stejný
   dokončený request vrať pouze jako cached replay: stejná session i tah,
   `replayed:true`. Status musí odpovídat dokončenému výsledku.
5. Po výpadku ověř status se stejným ID. Chyba autentizace nebo limit používání
   po zahájení nativního procesu není úspěch ani policy-schema refusal. Uchovej
   stav a bezpečnou klasifikaci; neměň účet, poskytovatele či model, neprováděj
   automatický login/refresh/clear-cache a nesdílej raw diagnostiku.

Po aktualizaci musí běžící MCP server načíst nový kód. U `exists:true` aktuální
status obsahuje verzi stavu a u v2 nativní runtime; starý server bez těchto polí
neprokazuje běh nové instalace. Čerstvé stdio spojení může použít stejnou
registrovanou instalaci, argumenty a env. Nevybírej kvůli testu alternativní
bridge, profil, poskytovatele či nativní CLI task.

Přesný nativní test je oddělený od běžných CI prerequisites:
nastav výslovně absolutní cestu k ověřenému executable 2.1.322:

```powershell
$env:NATIVE_CONTRACT_CLAUDE_EXE = (Get-Command claude.exe -CommandType Application | Select-Object -First 1).Source
npm.cmd --prefix bridge run test:native:2.1.322
```

Test vyžaduje oficiální Windows x64
executable s výše uvedeným SHA256, používá pouze vlastní syntetické profily
a loopback/deny transport. Neověřuje přihlášení, entitlement ani postižený živý
profil a nespouští úlohu přes alternativního poskytovatele.

Samostatná regrese `test:native:2.1.319` zůstává dostupná; před jejím spuštěním
vyber výslovně referenční executable 2.1.319. Změna cesty testovacího artefaktu
nemění registraci, profil ani model živého bridge.

`CLAUDE_AUTH_FAILED` (například native 401) po zahájení úlohy už není totéž co
preflight chyba. Neprováděj automatický login/refresh ani znovuodeslání. Nejprve
stav a dopady, přihlášení/přístup k modelu řeš zvlášť. MCP timeout rodiče nastav
dostatečně dlouhý; Codex instalátor nastavuje startup 30 s a tool timeout
`TimeoutSeconds + 60` pomocí zachovaného timeout helperu.

## Přerušený tah, v1 a stav

1. Zavolej `claude_status` se stejným `conversation_id`. Startup/status/cache
   nepotřebují native preflight ani funkční executable/login.
2. `ready`: vyzvedni `last_result` nebo přesně dokončený request ID a stejnou
   zprávu. Cache nepřidá tah, nepotřebuje aktuální native login. Jiné tělo se
   stejným ID je `REQUEST_ID_CONFLICT`.
3. **v1**: pouze status a přesný completed replay. Nový tah je `LEGACY_SESSION`;
   žádná automatická migrace či nahrazení session.
4. **v2**: model, účet, runtime, profil a cwd zůstávají připnuté. Nový tah
   normalizuje i starou access policy na `bypassPermissions`, `allowedTools=[]`,
   `disableTools=false`. Replay a status zůstávají historické do nového tahu.
   Nová policy se uloží s pending stavem; před-submission chyba obnoví původní ready.
   `inference_allowed` není příslib entitlementu ani nový preflight.
5. Nový tah nejprve provede preflight, pak durable `pending`, pak finální recheck
   bezprostředně před supervised spawnem. Odmítnutí před submission callbackem
   obnoví původní ready snapshot; pokud se obnova neuloží, pending bezpečně zůstane.
   Nová alokovaná turn-0 session se nemaže ani nevymění.
6. Selhání po callbacku zůstává `uncertain`: subprocess mohl provést změny.
   Prohlédni pracovní adresář a lokální transcript uvedené session. Nic automaticky
   neopakuj a nemaž stav. Nové ID po vědomém operátorském rozhodnutí je **nová
   historie**, nikoli obnova původní session.

Konkurent stejné konverzace dostane `CONVERSATION_BUSY`. Lock obsahuje PID,
hostname a čas, automaticky se nepřebírá. Teprve po ověření smrti původního serveru
**i dítěte** lze řešit konkrétní osiřelý lock; pending/uncertain tím nezmizí.
Různá conversation ID mohou běžet paralelně nad stejným nativním profilem,
i z více Codex CLI/MCP procesů a vedle samostatně spuštěných Claude CLI.
Profilový zámek ani třicetisekundová fronta se nepoužívají. Provozní zápisy
ostatních relací toleruje sémantická kontrola globální konfigurace; skutečná
změna přihlášení, oprávnění, politik nebo jiného chráněného obsahu se dál odmítá.
Konverzační zámek zabraňuje pouze dvěma současným tahům stejné historie ve
stejném úložišti stavu. Po aktualizaci restartuj MCP servery, aby neběžela stará
implementace s profilovým zámkem a kontrolou každého zápisu `.claude.json`.

Otisk účtu zahrnuje nativní metadata UUID účtu, e-mailu, organizace a typu
předplatného i identitu profilu. Změna tohoto otisku sama o sobě nedokazuje,
která položka se změnila. Uložený souhrnný hash nelze zpětně rozložit. Bridge
proto nepřepisuje identitu konverzace podle současného přihlášení, a to ani
u `ready` konverzace s `turn: 0`. Pokud byla změna přihlášení záměrná, pro práci
pod novou identitou vytvoř vědomě novou konverzaci a předej celé zadání znovu.
Pokud záměrná nebyla, nejprve ověř správný nativní účet a profil. Nové ID není
obnova předchozí historie ani oprava neověřené organizační politiky.

`CORRUPT_STATE` není prázdná historie. Nemaž stav jako cache; jeho ztrátu nelze
odlišit od nového conversation ID. Bridge stav i odpovídající nativní transcript
jsou nutné pro kontinuitu. Pro ruční `claude --resume <session_id>` by musel
operátor zachovat správný nativní executable/profil/cwd; nespouštěj současně bridge
ani nepředpokládej, že ruční pokračování má bridge routing/permission guardy.

Stav obsahuje odpovědi a cache, native transcript zadání/výsledky. Úložiště
nesdílej s nedůvěryhodnými uživateli; Windows dědí ACL. Atomic rename/flush nejsou
garance při poruše disku. Automatické mazání profilů/transcriptů bridge nenabízí.

<a id="reliability-47"></a>
## Reliability 47: neuzavřené NATIVE_DRIFT

Následující záznam popisuje historické kontroly metadat souboru před zavedením
sémantické kontroly. Nová kontrola řeší doložené kolize provozních zápisů, nikoli
zpětné vysvětlení všech historických chyb nesouvisejících s globální konfigurací.

Dne 2026-10-08 se na Claude Code 2.1.293 podařilo bez odeslání úkolu reprodukovat
`NATIVE_DRIFT / GLOBAL_METADATA_CHANGED` během `doctor`: jedinou změnou chráněné
projekce bylo přidání/odstranění výše popsaného nulového feature flagu. Úzká
normalizace jeho defaultu řeší tento scénář; není důkazem příčiny všech starších
odmítnutí ani uzavřením položky 47. Kontroly změn účtu, oprávnění a ostatních
feature flagů ani zákaz automatického retry se nemění.

Historicky Q-A2 integration běh měl **26 PASS / 4 FAIL**, další nezměněné běhy
30/30. První nezávislé probes měly 5/7, následně 7/7. Spontánní chyby na
`native-runtime.js:481/487` pozdější omezené D/R-D/Q-D tracing testy nereprodukovaly
ani nevysvětlily. **Zelený rerun není root cause nebo reliability PASS.**

- Řádek 481 porovnává zdroje **bez `.claude.json`**. Známý první global metadata
  zápis jej sám nevysvětluje.
- Q-D zvlášť doložil očekávané odmítnutí na 487 při řízeném překrytí dvou
  příprav na stejném syntetickém profilu: accepted writer A změnil global soubor
  během stabilního baseline B (844 → 966 bajtů). B nic neodeslal; následná
  identita byla stejná. To vysvětluje **tento řízený scénář**, ne historické 481.
- Konzervativní prelaunch odmítnutí chrání submission, ale znamená reálné omezení
  dostupnosti. Bridge neimplementuje globální zámek profilu ani retry acceptance.

Uchovej první selhaný log a verze/hashes. Při dalším výskytu pozoruj sanitizovaná
per-source metadata/digests a inventory přes **privátní syntetické testovací seams**,
bez parsování credentials a bez oslabení guardů. Starší observer měl jen metadata
a agregátní hashe; nelze slibovat lokalizaci každé registry/hash/inventory změny.
Volitelný `test/native-observer-fixture.js` je jen testovací preload, ne veřejný
runtime přepínač. Zápis evidence může ovlivnit časování. Logy hashuj až po uzavření
jejich writerů; první starý diagnostic manifest zachytil svůj log příliš brzy.
Finální release stále vyžaduje explicitní disposition položky 47.

## Offline testy, CI a smoke

```powershell
npm.cmd --prefix bridge ci --ignore-scripts --no-audit --no-fund
$env:NATIVE_CONTRACT_CLAUDE_EXE = (Get-Command claude.exe -CommandType Application | Select-Object -First 1).Source
npm.cmd --prefix bridge test
npm.cmd --prefix bridge run doctor
# Dílčí skupiny, nikoli náhrada plného gate:
npm.cmd --prefix bridge run test:unit
npm.cmd --prefix bridge run test:native
npm.cmd --prefix bridge run test:installer
```

Explicitní seznamy souborů jsou kompatibilní s Windows/Node 20 bez shell globů.
Úplná Windows sada vyžaduje oba PowerShell shelly, .NET Framework compiler a
nativní Claude Code **vyšší než 2.1.263**. Windows CI používá **2.1.268**.
Při chybějícím PowerShellu test předpokladů selže. Native suites ověřují verzi/flags, používají
disposable syntetické home/config/project profily, loopback a ancillary deny
proxy; žádné reálné credentials ani modelové služby. Testovací API-key či fallback
negativní/pozitivní controls nejsou podpora těchto režimů ve veřejném runtime.
Instalační suite používá offline doubles CLI/npm/doctor; sama nedokládá celou
reálnou instalaci nebo reálnou Codex serializaci. Oddělený full-source rehearsal
musí přesně uvést své zbývající doubles. Nejde o OS sandbox/entitlement důkaz.

### Historický blocker installer testu na Node20; B4 čeká na finální gate

Dřívější C aggregate na ověřeném portable Node **20.20.0** nebyl úspěšný:
installer fixture vytvořila hardlink běžícího executable a úklid odmítl `EPERM`
(`unlink`). Minimální reprodukce se stejnými cleanup parametry selhala přibližně
po 24,6 s; Node24 ekvivalentní link odstranil. Dlouhý installer proces byl tehdy
explicitně ukončen. Non-installer 112 PASS nebylo celý Node20 aggregate PASS.

Opravu fixture a discovery více PATH kandidátů nyní vlastní B4; její nezávislé
kontroly a finální current-source aggregate musí potvrdit uzavření. C2 installer
suite během B4 změn nespouští. Historická evidence zůstává zachovaná; žádné skipy,
ignorování cleanup chyby nebo retry-to-green. Tento infrastrukturní problém je
oddělený od nevyřešené native reliability 47.

### CI selhání 34465086190: cesty, úklid a časování

[Běh 34465086190](https://github.com/JOhugo6/codex-cc-bridge/actions/runs/34465086190)
na commitu `2e76009` měl zelené native suites, ale selhal v instalátoru na obou
verzích Node. Neodhalenou kolizi lokální registrace způsobovalo rozdílné vyhodnocení krátké
cesty Windows (`RUNNER~1`) a jejího plného názvu. Instalátor nyní používá
`fs.realpathSync.native`; regression testy pokrývají krátké cesty, junction aliasy,
zachování cizí registrace i odlišný sousední projekt.

Úklid syntetických profilů má omezené opakování při dočasném zamčení souboru
(nejvýše pět opakování se základní prodlevou 100 ms). Trvalá chyba nebo zbylé
soubory stále znamenají selhání. Chyba `spawnSync`, včetně timeoutu, se vypíše jako
chyba spuštění a neinterpretuje se jako očekávané odmítnutí konfigurace.

[Běh 34563175266](https://github.com/JOhugo6/codex-cc-bridge/actions/runs/34563175266)
navíc doložil překročení 15s limitu při prvním startu syntetického backendu a
PowerShell timing probe. Funkční testy backendu a tato diagnostika mají nyní
60s limit; měřené časy zůstávají viditelné a timeout stále selže. Testy záměrného
timeoutu, zrušení a zániku rodiče i produkční limity se nemění.

Pravděpodobný 90s timeout instalátoru a výrazné zpomalení PowerShellu 5.1 z původního
běhu nebyly lokálně reprodukovány. Jejich příčina zůstává neověřená; limit
instalátoru nebyl zvýšen. Lokální testy ani tato oprava nejsou důkazem zeleného
hosted CI běhu nového commitu.

<a id="native-ci-provisioning"></a>
### Pinovaný native CI provisioning

Windows matice **20.20.0 / 24.12.0** má unit/installer job a samostatný fail-closed
native-contract job. CI npm používá lockfile a `--ignore-scripts --no-audit --no-fund`.
Všechny suites včetně `tool-free.test.js`, `tool-free-native.test.js` a
`provision-native.test.js` jsou explicitně v `npm test`; odpovídající unit/native
podskupiny je zahrnují. Žádný živý smoke ani automatický login.

`bridge/ci/provision-native.js --output <nový-absolutní-adresář>` je samostatný
CI-only downloader, nikoli instalátor nebo veřejná konfigurace bridge. Rodič
výstupního adresáře musí existovat, výstupní adresář ještě nesmí existovat.
Stahuje přímo executable, takže není potřeba rozbalování archivu. Přijaté bajty
mají pevnou velikost a SHA-256. Soubor `claude.exe` nebo `claude` vznikne přejmenováním až
po úspěšném ověření. Helper nikdy nic nespouští. Při chybě uklidí jen právě
vytvořený vlastní adresář; existující cíl odmítne a zachová. Celkový download limit
je 120 s. Provisioner podporuje Windows x64 a Linux x64.

CI pin 2.1.268 doložený 2026-09-11 (runtime přijímá stabilní verze > 2.1.263):

- Oficiální distribuci určuje [bootstrap.ps1](https://downloads.claude.ai/claude-code-releases/bootstrap.ps1), pouze přečtený, nikoli spuštěný.
- [Manifest 2.1.268](https://downloads.claude.ai/claude-code-releases/2.1.268/manifest.json), `platforms.win32-x64`.
- [Přímý executable](https://downloads.claude.ai/claude-code-releases/2.1.268/win32-x64/claude.exe), **221637792 bajtů**.
- SHA256 **`1e472bcfd49449e73ef76698c87f6583055aeb88dc41ca190a9c12c6791b5eea`**.
- [Detached manifest signature](https://downloads.claude.ai/claude-code-releases/2.1.268/manifest.json.sig) byla ověřena odděleně s [oficiálním klíčem](https://downloads.claude.ai/keys/claude-code.asc), fingerprint **`31DDDE24DDFAB679F42D7BD2BAA929FF1A7ECACE`**, porovnaným s [oficiální dokumentací](https://code.claude.com/docs/en/setup#binary-integrity-and-code-signing).

Linux CI pin **2.1.322 x64** vychází z [podepsaného manifestu](https://downloads.claude.ai/claude-code-releases/2.1.322/manifest.json).
[Binárka](https://downloads.claude.ai/claude-code-releases/2.1.322/linux-x64/claude)
má **341914128 bajtů** a SHA-256
**`bfb3703ad5380242328459bc62ada4bde8ae7ba57c6e1eeadb9c00e08874c478`**.
Ověření [podpisu manifestu](https://downloads.claude.ai/claude-code-releases/2.1.322/manifest.json.sig)
prošlo se stejným klíčem Anthropic.

Windows PR gate používá provisioner z base commitu. Pokud base stále připíná 2.1.263,
nejprve je potřeba začlenit samostatnou změnu CI artefaktu na 2.1.268 a aktualizovat
větev s runtime změnou; jinak nový požadavek > 2.1.263 správně odmítne starý artefakt.
Push build výsledného commitu používá jeho aktualizovaný provisioner.

CI používá již revidovaný pevný checksum v kódu; nestahuje za běhu nový trust key
ani nepřebírá nový hash z neověřeného manifestu. Jen přesná HTTPS URL, explicitní
TLS ověření (`rejectUnauthorized: true`), žádné redirecty, komprimovaná odpověď, `latest`, arbitrary URL/SHA env
nebo executable dodaný forkem. Nový pin vyžaduje novou kontrolu provenience a review.
Oficiální přesná verze byla dostupná; repository-variable fallback není potřeba.

Pro PR se helper checkoutuje zvlášť z `github.repository` a přesného
`pull_request.base.sha`; testovaný kód je normální PR checkout. Pro push se používá
`github.sha`. Helper z fork/head změn se pro provision nespouští. Při prvním PR
zavádějícím tuto schopnost může helper na base větvi ještě chybět: **externí
bootstrap BLOCKED**, dokud na důvěryhodné base větvi není revidovaný helper.
Neobcházej to přepnutím na fork/head helper nebo přenosem místního executable.

Po downloadu CI nastaví jen jobové `NATIVE_CONTRACT_CLAUDE_EXE` a před inference
spustí version/help kontrolu přes syntetickou fixture s loopback/ancillary deny
proxy. Runtime suites následně ověřují preflight a skutečné nativní chování.
Chybějící síť/artefakt/kompatibilita znamená selhání gate, nikdy successful skip.
Lokální offline test helperu používá soukromý loopback transport a syntetické
bajty, nedokládá hosted provoz. Lokálně byl zvlášť stažen a ověřen i přesný oficiální
artefakt do disposable temp; nejde o instalaci, publikaci nebo hosted workflow run.

### Živý smoke jen po zvláštním souhlasu

```powershell
# Toto je živá, potenciálně placená akce; nespouštěj jako součást offline testů:
npm.cmd --prefix bridge run smoke -- --live
# Alternativou opt-in je CLAUDE_BRIDGE_LIVE=1 pro tento proces.
```

Bez opt-in script vrací `SMOKE_OPT_IN_REQUIRED`, exit 1, bez MCP/úlohy i nových
souborů. `--help` je inertní. Jiné argumenty odmítne (`SMOKE_ARGUMENTS`); žádný
model/provider/transport parametr. Se souhlasem nastaví pouze child bridge policy:
`bypassPermissions`, plné nástroje, nativní MCP/hooks, Opus a timeout 120 s.
Smoke tedy může spouštět nástroje/hooks ze zvoleného profilu a není izolovaný.
Offline testy používají vlastní syntetické profily a lokální responder.

Smoke vytvoří vlastní malý temp cwd mimo repo a oddělený bridge state. Nezakládá
nový native auth profil: používá zvolený existující profil a normální preflight.
První zpráva žádá `ACK` a uložení náhodného syntetického markeru; po uzavření a
restartu MCP ověří přesný cached replay a druhou zprávou vyvolá marker. Kontroluje
v2 session/runtime/model identitu, neprázdné strukturované `model_evidence`, nula
permission denials, tahy 1/2 a uložené `policy.disableTools=false` a `permissionMode=bypassPermissions`. Sebepopis není
důkaz. Chybějící/změněná evidence selže, nikoli automatický fallback nebo retry.

**Spotřeba reálného tarifu/usage, možné náklady a zachované native transcripty.**
Globální nativní instrukce mohou stále platit; tiny cwd neslibuje doslova nulový
jiný context. Script je nemaže ani neodstraňuje permissions/settings. Úspěch po
uzavření obou MCP klientů uklidí pouze vlastní cwd/bridge state. Chyba zachová
adresář uvedený jako `retained_smoke_directory`; `task_submitted: "unknown"`
konzervativně nevylučuje provedenou inference. Zkontroluj stav i nativní transcript
před dalším rozhodnutím. Script neprovádí login/refresh ani automatickou obnovu.

Live smoke při této implementaci **nebyl spuštěn**. Privátní offline MCP a skutečný
native loopback rehearsal nejsou důkaz živého přístupu k modelu. Žádný unit/native
CI test nesmí volat živou cestu s reálným profilem; pro ni je nutný zvláštní souhlas.

## Odinstalace

Pouze po samostatném rozhodnutí na správném PC/rodičovském rootu:

```powershell
claude mcp remove claude_bridge --scope user
# Jen pokud je instalován i Codex cíl:
codex mcp remove claude_bridge
```

Poté řeš jen vlastní `claude-peer` discovery adresáře a nainstalovaný server.
Stav, zálohy a native transcripty ponech, potřebuješ-li kontinuitu/recovery.
Nemaž celé user profily ani nesouvisející MCP/skills. Restartuj rodiče.
