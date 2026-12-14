# Domino 2027 · mövcud D1 bazası və mobil buraxılış

Ünvan https://domino.379actuary.workers.dev/ olaraq qalır. Mövcud domino Worker adını, D1 identifikatorunu və 379actuary alt domenini saxlayın. Yeni D1 yaratmayın. test/league.sql yalnız lokal sınaq üçündür.

## Buraxılışdan əvvəl

1. Canlı bazanın sxemini oxuyun. matches cədvəlində comment, result=4 dəstəyi, ai_cache və audit_log olmalıdır. İlk 0001_init.sql təkbaşına kifayət etmir. Nümunə sxemi canlı bazada işə salmayın. TARİX sahəsinin əvvəlki saat qurşağını yoxlayın. Yeni oyun vaxtları Bakı vaxtı ilə yazılır.
2. Mövcud Cron, Worker dəyişənləri, R2, D1 və rate limit bağlantılarını müqayisə edin. Əlavə Cron tapılsa saxlayın. İşləyən versiyanın ID-sini və D1 Time Travel bərpa nöqtəsini qeyd edin. ADMIN_ACCESS_KEY, GROUP_ACCESS_KEY və SESSION_SECRET aktiv qalmalıdır. AI üçün ANTHROPIC_API_KEY tələb olunur.
3. Hesabdan ayrı yüklənmiş SQL nüsxəsini qoruyun. npx wrangler d1 export domino --remote --output=domino-before.sql. Faylı Git-ə göndərməyin. Mümkünsə ayrıca məxfi R2 bucket üçün BACKUPS binding əlavə edin və saxlanma müddətini təyin edin. D1-in özündəki nüsxə bazanın silinməsindən qorumur.
4. node --test test/*.test.mjs və python test/mobile.py yoxlamalarını keçirin. Mobil test Playwright və Chromium istifadə edir. CHROME dəyişəni ilə yerli brauzer seçilə bilər.
5. Təsdiqdən sonra mövcud Worker-ə yerləşdirin. Admin panelində Tam ehtiyat nüsxə düyməsi ilə JSON endirin. node scripts/restore.mjs backup.json check.sqlite əmri yalnız yeni lokal fayl yaradır. Oyun və oyunçu saylarını, son nəticəni və reytinqi müqayisə edin. Bərpa xətasında sıfırlamanı dayandırın.

## Dekabrın 30-u

Oyun girişini dayandırın. Ehtiyat nüsxəni saxlayın. Yalnız tətbiqin admin sıfırlamasından istifadə edin. Oyunçular da silinir. Lazım olan adları saxlayın. Telegram bağlantısı qalır. Heç bir silmə avtomatik baş vermir. Yanvarın 1-dək test oyunu əlavə etməyin. 2027-01-01 00:00 AZT-dən tətbiqdə toplu sıfırlama bağlanır. Əvvəlki məlumatlar öz-özünə təmizlənmir.

## Nəzarət və bərpa

Gündəlik saat 12:00 AZT-də nüsxə yazılır və yenidən oxunur. D1 ehtiyat variantı son 14 gündəlik nüsxəni, əl ilə və sıfırlamadan əvvəl alınanları ayrıca saxlayır. D1 üçün league_snapshots cədvəlində eyni key üzrə part artan sıra ilə body hissələrini birləşdirin. R2 üçün ayrıca JSON obyektini götürün. JSON oyun cədvəllərini saxlayır. Tam sxem, indekslər və Worker sirləri üçün ayrıca bərpa planı lazımdır.

GitHub Actions əsas branch-də aktivləşdikdən sonra hər saatın 17 və 47-ci dəqiqəsində sayt və /api/health yoxlanır. 36 saatdan köhnə nüsxə, HTTP xətası və ya gözlənilməyən cavab işi uğursuz edir. Actions bildirişlərini yoxlayın. Bu, avtomatik keçid və ya fasiləsizlik zəmanəti vermir. İlk sınaq üçün backup yaradıb workflow_dispatch başladın.

Xəta olarsa yeni girişləri saxlayın. Əvvəl tətbiqin uyğun işlək versiyasını bərpa edin. Sıfırlama kilidinin köhnə kodda olmadığını nəzərə alın. D1 bərpasını əvvəlcə ayrı sınaq mühitində yoxlayın. Son düzgün nüsxədən sonrakı oyunları tutuşdurmadan canlı bazanın üzərinə yazmayın.

PR #12-dəki oyun siyahısı daxildir. Onu ayrıca birləşdirməyin. PR #8 köhnə pairs sorğusuna aiddir. Aktiv pregame göstərişi son beş birgə oyunu, Elo və üz-üzə nəticələri müqayisə edir. Favorit hesablaması Elo əsasında qalır. Proqnoz dəqiqliyini real oyunlar toplandıqdan sonra ölçün.
