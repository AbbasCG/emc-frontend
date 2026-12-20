# Appointment and Queue Systems at Malaysian Klinik Kesihatan (KK), focus Melaka / KK Merlimau (as of Dec 2026)

> Method note: page fetching was blocked in this session (bernama.com, sinarharian.com.my and moh.gov.my would not resolve), so every finding below comes from web-search result summaries and snippets, not from reading the full pages. Treat exact figures as "reported by the cited outlet". Anything marked UNVERIFIED comes only from blogs, vendor marketing or a single uncorroborated snippet.

## 1. MySejahtera "Janji Temu" (appointment) for KK: what it does, and does it show a live queue or ETA?

### Takeaway
MySejahtera is MOH's official channel for booking **time-slot appointments** at KK and dental clinics. It has run since Dec 2022 (673 KK at launch), covers 18 service types, and has logged more than 29 million appointment transactions. No official source says it shows a **live queue position, ETA, or "your turn is near" notification**. MOH is integrating MySejahtera with CCMS (the clinic EMR), but the confirmed scope of that work is health records and appointments, not live queue status. That gap (real-time queue visibility and ETA, plus smart handling of walk-ins and emergencies) is still open.

### Cited Findings
- Dec 2022: KK appointments moved to MySejahtera. The Health Minister said the system had been implemented in **673 Klinik Kesihatan**. Before that, KK appointments were made through **Qmed Asia** — [Lowyat.NET, Dec 2022](https://www.lowyat.net/2022/291230/mysejahtera-appointments-klinik-kesihatan/); also [TechTRP, 28 Dec 2022](https://techtrp.com/news/2022/12/28/you-can-now-use-mysejahtera-to-set-up-medical-checkups-at-government-clinics/)
- May 2023: MOH extended the MySejahtera appointment feature to dental clinics — [BusinessToday, 15 May 2023](https://www.businesstoday.com.my/2023/05/15/moh-to-extend-mysejahtera-appointment-services-in-dental-clinics/)
- MySejahtera supports booking for **18 types of healthcare services** at health and dental clinics, with **more than 29 million appointment transactions** so far. MOH is "integrating CCMS with MySejahtera", which holds health records of about 30 million people (Deputy Health Minister in Dewan Rakyat, 8 Jul 2026) — [Malay Mail, 8 Jul 2026](https://www.malaymail.com/amp/news/malaysia/2026/07/08/cloudbased-system-speeds-up-patient-flow-at-public-clinics-81pc-seen-within-60-minutes-says-deputy-health-minister/226822); [Utusan, Jul 2026](https://www.utusan.com.my/nasional/2026/07/integrasi-ccms-mysejahtera-percepat-rawatan-kurang-kesesakan-klinik/)
- RTM says the CCMS–MySejahtera integration brings together vaccination, prescription, dental, health-screening and clinic-visit-summary records. **Queue numbers are not mentioned** — [Berita RTM](https://berita.rtm.gov.my/nasional/senarai-berita-nasional/senarai-artikel/pelaksanaan-ccms-kurangkan-tempoh-menunggu-pesakit/)
- A doctor told FMT that the integration also lets doctors see a patient's treatment records from other CCMS facilities. The headline frames this as a move "from the queue book (buku giliran) to CCMS" — [FMT, 6 Sep 2026](https://www.freemalaysiatoday.com/category/bahasa/tempatan/2026/09/06/daripada-buku-giliran-ke-ccms-urusan-pesakit-kini-lebih-lancar)
- Official MOH position on walk-ins (around 1 Jan 2026, debunking a viral claim that walk-ins had ended):
  - Appointments are the **primary** method, but walk-ins are still treated after **triage**.
  - Appointment patients get **priority according to their time slot**.
  - Walk-in remains available especially for emergencies, senior citizens and people who have difficulty with technology.
  - Sources: [The Star QuickCheck, 1 Jan 2026](https://www.thestar.com.my/news/true-or-not/2026/01/01/quickcheck-have-government-clinics-stopped-accepting-walk-in-patients); [Lowyat.NET 2026](https://www.lowyat.net/2026/377462/moh-government-clinics-walk-in-patients/); [World of Buzz](https://worldofbuzz.com/fact-check-are-govt-health-clinics-no-longer-taking-walk-in-patients-moh-debunks-viral-claim/)
- The Digital Ministry opened an **RM87m tender** for MySejahtera maintenance over 3 years. The scope reportedly covers appointment booking, walk-in and appointment history. This describes the future scope of the app, not a confirmed live walk-in feature — [CodeBlue, Jan 2026](https://codeblue.galencentre.org/2026/01/digital-ministry-opens-rm87m-tender-for-mysejahtera-app-maintenance-over-three-years/)
- Eligibility, from blogs only: users aged 18 and over can book for themselves and their dependants, and booking is free. **UNVERIFIED** — [bantuankini.my](https://bantuankini.my/temu-janji-klinik-kesihatan-kkm-mysejahtera/); [SAYS guide](https://says.com/my/lifestyle/how-to-book-klinik-kesihatan-appointment-via-mysejahtera)
- Blog claims, all **UNVERIFIED** and not backed by any MOH source:
  - MySejahtera offers a "get a walk-in queue number" option: [hiburan.my](https://www.hiburan.my/sistem-janji-temu-klinik-kkm/) / [infosemasa](https://infosemasa.com.my/cara-buat-temujanji-klinik-kerajaan/)
  - A "Check-In" option for walk-ins, subject to the clinic's availability: [LepakLah](https://www.lepaklah.com/how-to-book-a-klinik-kesihatan-appointment-via-mysejahtera)
  - Under CCMS, queue numbers appear on a screen: [RakyatHub](https://rakyathub.my/cara-buat-temu-janji-klinik-kesihatan-kkm-online-2026)
- Dental slots fill up, so a blog advises booking a day ahead — [Gadwinter](https://www.gadwinter.com/cara-buat-temujanji-klinik-gigi-kerajaan/)

### Inferences
- MySejahtera already solves **booking**. A new proposal should not build another booking app. It should add a **real-time layer**: live queue position and ETA, dynamic re-estimation when walk-ins and emergencies arrive, and "come now" push or SMS. Ideally this sits on top of MySejahtera and CCMS data (an API or integration pilot) or works as a clinic-side add-on.
- MOH's own rule (appointments have slot priority, walk-ins are triaged) is the business logic a real-time system must model. The UTeM call's stated problem ("patients come early for fear of losing their turn") suggests patients do not trust or cannot see slot priority. Transparency (ETA display or notification) is the missing piece.
- Because appointments are channelled through MySejahtera, MOH approval would likely require integrating with or complementing it rather than competing with it.

### Gaps
- No official MOH or MySejahtera documentation was found that confirms or denies a live queue, ETA or "turn approaching" notification. (The official site could not be fetched.)
- It is unknown whether KK Merlimau specifically offers MySejahtera booking, or for which services.
- No public API documentation for MySejahtera or CCMS was found.

## 2. Other MOH systems: CCMS, TPC-OHCIS, iQMS, waiting-time KPIs, EMR plans and budget

### Takeaway
The main current platform is **CCMS (Cloud-based Clinic Management System)**. It is MOH's cloud EMR and clinic-management system for KK and has been rolled out since 2024. As of Dec 2026, 510 KK were digitalised; the target is **all clinics by 2028** and hospitals by 2030, funded by an RM1b digital-health allocation. It replaces the older MIMOS-built **TPC-OHCIS**, which had a history of downtime. MOH also has an in-house **iQMS** (Integrated Queue Management System). The official waiting-time KPI is **90% of patients seen by a medical officer within 90 minutes**. MOH now publicises "81% within 60 min" at CCMS clinics, and the Minister's "3 hours to 30 minutes" claim is a headline figure.

### Cited Findings
**CCMS rollout and impact**
- CCMS installation began in 2024. By the end of 2025 it covered 412 KK; the plan was another 137 in 2026, with the remaining 588 to finish by the end of 2027 — [Buletin TV3](https://www.buletintv3.my/nasional/pendigitalan-menyeluruh-fasiliti-kesihatan-primer-dijangka-selesai-2027-kkm/). An RTM report says MOH planned to extend CCMS to 588 KK by year-end — [RTM](https://berita.rtm.gov.my/nasional/senarai-berita-nasional/senarai-artikel/kkm-perluas-ccms-ke-588-klinik-kesihatan-seluruh-negara/). Another report says 156 KK were on CCMS, with 70% of patients served in under 30 minutes (date unclear) — [The Sun](https://thesun.my/berita/tempatan/156-klinik-kesihatan-dilengkapi-sistem-digital-ccms-dzulkefly-aj14486251/)
- Jul 2026 (Deputy Health Minister): at CCMS clinics, **81% of patients see a medical officer within 60 minutes**. Before CCMS, waits at some KK reached up to 3 hours. The target is CCMS in **2,917 KK** and DIS in **728 dental clinics by 2028** — [Malay Mail, 8 Jul 2026](https://www.malaymail.com/amp/news/malaysia/2026/07/08/cloudbased-system-speeds-up-patient-flow-at-public-clinics-81pc-seen-within-60-minutes-says-deputy-health-minister/226822); [NST](https://www.nst.com.my/amp/news/nation/2026/07/1483927/one-hour-waiting-time-81pc-patients); [BusinessToday](https://www.businesstoday.com.my/2026/07/08/digitalisation-reduced-patient-wait-time-to-60-minutes-at-govt-clinics-moh/); [SAYS](https://says.com/my/news/81-of-klinik-kesihatan-patients-now-see-a-doctor-within-an-hour)
- Jan 2026: MOH's 2026 plan included expanding CCMS to **2,489 primary health facilities** — [Harapan Daily, 7 Jan 2026](https://harapandaily.com/2026/01/07/2026-tahun-pelaksanaan-menyeluruh-reformasi-kesihatan-kkm-dr-dzulkefly/); [The Sun](https://thesun.my/berita/tempatan/kkm-tetapkan-2026-sebagai-tahun-pelaksanaan-reformasi-kesihatan/)
- Sarawak: 153 clinics on the cloud system by Jan 2026 — [The Star, 15 Jan 2026](https://www.thestar.com.my/news/nation/2026/01/15/153-clinics-in-sarawak-equipped-with-cloud-based-management-system); [DayakDaily](https://dayakdaily.com/sarawak-adopts-cloud-based-clinic-management-system-153-clinics-now-digital/)
- **14–15 Dec 2026**:
  - MOH targets full digitalisation of clinics by **2028** and hospitals by **2030**, five years ahead of the Health White Paper timeline.
  - **510 KK** were digitalised in 2026, up from 97 in 2023.
  - The plan centres on **MyEHR** (integrated EHR linking government facilities) and **MDHCN** (public–private record sharing), under a "one person, one record" policy.
  - MOH is working with MCMC to connect 2,488 primary care clinics by 2028.
  - Sources: [The Star, 14 Dec 2026](https://www.thestar.com.my/news/nation/2026/12/14/health-ministry-targets-full-digitalisation-of-clinics-by-2028-hospitals-by-2030); [BusinessToday, 14 Dec 2026](https://www.businesstoday.com.my/2026/12/14/government-targets-full-digitalisation-of-public-health-clinics-by-2028/); [Malay Mail, 14 Dec 2026](https://malaymail.com/news/malaysia/2026/12/14/one-person-one-record-health-ministry-aims-for-fully-digital-clinics-by-2028/247146); [Lowyat](https://www.lowyat.net/2026/411539/moh-digitalisation-clinics-2028/)
- Conflicting earlier timelines:
  - Dec 2025: national digital health system ("one citizen, one record") by 2029 — [Malay Mail, 11 Dec 2025](https://www.malaymail.com/amp/news/malaysia/2025/12/11/one-citizen-one-record-govt-to-roll-out-national-digital-health-system-by-2029-says-dzulkefly/201520)
  - EMR in primary care to complete by 2027 — [The Vibes](https://www.thevibes.com/articles/lifestyles/120041/moh-to-complete-electronic-medical-records-rollout-in-primary-care-by-2027)

**Budget**
- Budget 2026: MOH allocation RM46.5b. **RM31.3m** to expand CCMS in health clinics. **RM650m** "Future Healthcare" initiative under MCMC, including internet connectivity in health institutions — [MOF Budget 2026 touchpoints PDF](https://www.investmalaysia.gov.my/media/masod55b/ministry-of-finance-budget-2026-touchpoints.pdf); [CodeBlue, Oct 2025](https://codeblue.galencentre.org/2025/10/budget-2026-a-better-understanding-of-mohs-allocation-chua-hong-teck/); [The Sun, RM650m MOH–MCMC deal](https://thesun.my/news/malaysia-news/moh-mcmc-ink-deal-for-rm650-million-digital-health-overhaul/)
- 31 Aug 2026: an additional **RM350m** brought the MOH digital/EMR allocation to **RM1b**, letting MOH double the target number of digitalised facilities. The programme covers 150 hospitals and about 2,000 KK (some reports say 2,488 facilities) — [NST, Aug 2026](https://www.nst.com.my/news/nation/2026/08/1522743/additional-rm350mil-brings-moh-allocation-rm1b-accelerates-emr); [Bernama](https://www.bernama.com/en/general/news.php?id=2601235); [BusinessToday, 16 Jun 2026](https://www.businesstoday.com.my/2026/06/16/govt-rolls-out-digital-health-initiative-across-150-hospitals-2488-facilities/)
- A Newswav item headlined "RM1b digital healthcare initiative to help cut waiting times — Exco" (a state exco; the state is not visible in the snippet) — [Newswav](https://newswav.com/article/rm1b-digital-healthcare-initiative-to-help-cut-waiting-times-exco-A2609_zfXxZu)

**TPC-OHCIS (legacy)**
- MIMOS-built EMR / clinical information system for MOH primary care, covering health and dental outpatients — [MIMOS](https://www.mimos.my/portfolio/healthcare-system); [MIMOS fact sheet](https://www.mimos.my/wp-content/uploads/2019/11/Fact_Sheet_TPC-OHCIS_001-0930A.pdf)
- May 2024: reported to suffer frequent disruptions at peak hours, delaying treatment — [Malay Mail, 25 May 2024](https://www.malaymail.com/news/malaysia/2024/05/25/health-clinic-information-system-allegedly-lacks-relevance/136491)
- MOH tender T/P&P 93/2024 for TPC-OHCIS operations and maintenance — [MOH tender notice](https://www.moh.gov.my/en/pengumuman-terkini/tahun-2024/iklan-tender-no-t-p-p-93-2024-fta-cptpp-perkhidmatan-sokongan-operasi-dan-penyelenggaraan-bagi-perkakasan-perisian-aplikasi-dan-rangkaian-untuk-teleprimary-care-oral-health-clinical-information-system-tpc-ohcis-kementerian-kesihatan-malaysia)
- A 2005 UiTM thesis says the TPC appointment module was not accessible to the public — [UiTM thesis record](https://neuaxis.mod.gov.my/neuaxis/Record/uitm-1678/Details)

**MOH iQMS (Integrated Queue Management System)**
- An MOH document describes iQMS, built to reduce maintenance cost and link services with ICT. Stack: PHP, AngularJS, Apache, MariaDB, with **Google Firebase for notifications** — [MOH iQMS PDF](https://www2.moh.gov.my/moh/resources/promo_app_kkm/IQMS/IQMS.pdf). Deployment scope and date are unknown (UNVERIFIED).

**Waiting-time KPI**
- Kamus Reten Primer 2024: target is **90% of clients seen by a medical officer within 90 minutes or less**, measured from "create visit" to the MO opening the case ("open cd") — [Kamus Reten Primer 2024 (anyflip)](https://anyflip.com/smbst/bzku/basic)
- The MOH budget document has a similar indicator for specialist clinics (90% seen within 90 min) — [MOF BP.42 2023](https://belanjawan.mof.gov.my/pdf/belanjawan2023/perbelanjaan/BP.42.pdf)
- Feb 2025: the Minister claimed waits fell from 3 hours to 30 minutes, measured from counter check-in to seeing a health worker, at 50 KK digitalised in 2024 — [Sinar Harian](https://www.sinarharian.com.my/article/710532/berita/nasional/manfaat-pendigitalan-waktu-menunggu-di-klinik-kerajaan-dipendekkan-3-jam-ke-30-minit---dr-dzulkefly); [RTM](https://berita.rtm.gov.my/nasional/senarai-berita-nasional/senarai-artikel/transformasi-kkm-tempoh-menunggu-klinik-kerajaan-kini-30-minit/); [Majoriti, 3 Feb 2025](https://majoriti.com.my/berita/2025/02/03/bukan-lagi-tiga-jam-masa-menunggu-di-klinik-kesihatan-kini-30-minit---dr-dzulkefly)
- The operating policy "Polisi Operasi Klinik Kesihatan 2024" exists. It could not be fetched; it is likely to contain appointment and walk-in rules — [MOH PDF](https://www.moh.gov.my/images/04-penerbitan/garis-panduan-kkm/POLISI%20OPERASI%20KLINIK%20KESIHATAN%202024.pdf)
- A virtual-consultation guideline for KK also exists — [BPKK guideline PDF](https://hq.moh.gov.my/bpkk/images/3.Penerbitan/2.Orang_Awam/10.Pembangunan_Polisi_Primer/PDF/garis_panduan_perkhidmatan_konsultasi_secara_maya_di_klinik_kesihatan.pdf)

### Inferences
- CCMS timestamps ("create visit", "open cd") are the same data points a real-time ETA engine needs. A proposal framed as an **"intelligent real-time queue/ETA layer on top of CCMS + MySejahtera"** fits national policy: the RM1b digitalisation drive and the 90-min/60-min KPIs. A standalone system would duplicate CCMS.
- MOH already measures the KPI. A pilot could show improvement on that official metric, plus a new metric not currently tracked: **early-arrival time / time spent on premises before the appointment slot**.
- iQMS shows MOH has built queueing in-house with Firebase notifications. A proposal should check whether iQMS or CCMS already has a queue-display module at KK Merlimau before scoping.

### Gaps
- No details were found on CCMS's internal queue module (whether it has a TV queue display, SMS calling, or ETA).
- No CCMS vendor or contractor name was found.
- The full text of Polisi Operasi KK 2024 (appointment rules) was not read.
- No authoritative breakdown of the RM1b between clinics and hospitals was found.

## 3. Pilots of virtual queues or related services in Malaysian public facilities, and results

### Takeaway
The main precedents are:
- **Qmed Asia (QueueMed)**: a Malaysian startup that ran the KK appointment and queue system before MySejahtera, and claims 400+ KK in 2020.
- **CCMS digital queueing** with measured waiting-time results.
- **Pharmacy-flow services**: drive-through, MyUBAT, Ubat Melalui Pos, lockers. **KK Merlimau itself received drive-through pharmacy in Jun 2026.**

No published Malaysian public-clinic pilot of a **real-time ETA / "come later" virtual queue** with formal results was found.

### Cited Findings
- Qmed Asia says it rolled out across **400+ Klinik Kesihatan in 2020**, and that its "Smart & One Queue" product is for government healthcare facilities. This is self-reported — [Qmed About](https://hello.qmed.asia/about-us); [Qmed Smart & One Queue](https://hello.qmed.asia/products/qmed-smart-queue)
- The Edge: the Qmed queue solution started in 4 government clinics and then expanded to several states — [The Edge](https://theedgemalaysia.com/node/650748); see also [KrASIA](https://kr-asia.com/queuemed-speeds-up-waiting-time-for-medical-appointments)
- Lowyat confirms KK appointments ran on Qmed Asia before the Dec 2022 MySejahtera switch — [Lowyat 2022](https://www.lowyat.net/2022/291230/mysejahtera-appointments-klinik-kesihatan/)
- Academic prototype "QKlinik", a web-based outpatient queue management system (UMP journal) — [IJSECS, UMP](https://journal.ump.edu.my/ijsecs/article/view/13142)
- **4 Jun 2026**: Melaka launched **drive-through pharmacy** at Hospital Melaka, **KK Masjid Tanah, KK Umbai and KK Merlimau**, under JKNM's Value Added Services programme, to ease congestion at pharmacy counters — [Malay Mail, 4 Jun 2026](https://www.malaymail.com/news/malaysia/2026/06/04/melaka-gh-masjid-tanah-umbai-and-merlimau-lets-patients-drive-through-to-get-their-meds/222500); [Bernama EN](https://www.bernama.com/en/news.php?id=2564615); [Bernama BM](https://bernama.com/bm/news.php?id=2564603)
- MOH pharmacy services aimed at waiting time and congestion: drive-through, MyUBAT pre-ordering, Locker4U, and medicine by post — [MOH Pharmacy drive-through](https://pharmacy.moh.gov.my/en/content/drive-through-pharmacy-service.html); [SAYS](https://says.com/my/tech/public-hospital-drive-thru-collect-medication-myubat)
- A Malaysian clinic audit found follow-up patients were still seen **by arrival time rather than appointment time** because the staggered appointment system was not enforced. It recommended enforcing staggered appointments and adding registration staff (this is the root cause the UTeM call describes) — [PMC5420318](https://pmc.ncbi.nlm.nih.gov/articles/PMC5420318)
- Simulation study (Malaysian outpatient clinic): changing consultation start times and patient arrival patterns could cut the number of patients waiting per hour by **10–21%** at peak — [PMC8871892](https://pmc.ncbi.nlm.nih.gov/articles/PMC8871892)
- Patients are less likely to be dissatisfied if waiting time is 30 minutes or less — [core.ac.uk paper](https://core.ac.uk/download/300389455.pdf). A 2026 MJM paper on patient care waiting time also exists (not read) — [e-MJM 2026 v81n2](https://www.e-mjm.org/2026/v81n2/patient-care-waiting-time.pdf)

### Inferences
- The strongest evidence-based pitch is **arrival-time management**: telling each patient when to arrive based on live queue state. The literature (arrival-time-based service, simulation gains of 10–21%) supports it, and it is distinct from MySejahtera's slot booking and from CCMS record-keeping.
- KK Merlimau's management has already adopted a congestion-reduction initiative (drive-through, Jun 2026), which suggests it is open to flow innovations and has a VAS programme framework that a pilot could plug into.
- A Qmed-like vendor already sold queue software to MOH. A university proposal must differentiate through **predictive ETA (for example, ML on CCMS timestamps), emergency and walk-in disruption modelling, and evaluation research**, not a generic queue ticket.

### Gaps
- No results data were found for Qmed's KK deployments.
- It is unknown whether Qmed is still active in KK after CCMS.
- No Selangor, Penang or Johor state virtual-queue pilots for public clinics were found in these searches.
- No WhatsApp-based appointment pilot at KK was found.

## 4. KK Merlimau, JKNM and PKD Jasin facts

### Takeaway
KK Merlimau is an MOH health clinic in Jasin district, Melaka, at 8437 Jalan Muhibbah 9A, Taman Merlimau, 77300. It is one of four Melaka sites with drive-through pharmacy (Jun 2026). No public data was found on its patient load, clinic category, or whether it is on CCMS or MySejahtera booking.

### Cited Findings
- Address: 8437, Jalan Muhibbah 9A, Taman Merlimau, 77300 Merlimau, Melaka. Listed among the KK of Daerah Jasin — [PKD Jasin site](https://sites.google.com/moh.gov.my/pkdjasin/bilik-gerakan); [JKNM KK list](https://jknmelaka.moh.gov.my/xs/page.php?s=lokasi-klinik-kesihatan); [MOH Melaka KK list](https://www.moh.gov.my/en/health-facilities/health-clinic/melaka)
- Patients from KK Umbai and KK Merlimau can use the Serkam community rehabilitation centre — [Bernama](https://bernama.com/bm/news.php?id=2574131)
- Drive-through pharmacy at KK Merlimau since Jun 2026 — [Malay Mail](https://www.malaymail.com/news/malaysia/2026/06/04/melaka-gh-masjid-tanah-umbai-and-merlimau-lets-patients-drive-through-to-get-their-meds/222500)
- For comparison, KK Jasin (the district's main clinic) is listed with hours Mon–Fri 7.30am–9.30pm and Sat 8.00am–12.00pm, tel 06-5294636 (listing may be out of date) — [JKNM KK list](https://jknmelaka.moh.gov.my/xs/page.php?s=lokasi-klinik-kesihatan)
- Melaka context:
  - RM8m allocated in Mar 2025 to repair 13 dilapidated or overcrowded KK — [The Star, 16 Mar 2025](https://www.thestar.com.my/news/nation/2025/03/16/melaka-allocates-rm8mil-to-repair-13-health-clinics); [Utusan](https://www.utusan.com.my/nasional/2025/03/melaka-terima-peruntukan-rm8-juta-naik-taraf-13-klinik-kesihatan-daif/)
  - RM1.8b of health infrastructure is planned for Melaka under RP2 of the 13th Malaysia Plan, including rebuilding the Jasin clinic and a district integrated complex — [Bernama, 7 Jun 2026, per search summary](https://bernama.com/en/news.php?id=2565703)
- Jul 2026, Melaka health exco Ngwe Hee Sem:
  - Five state initiatives cut waiting cases from 57,888 (2024) to 55,479 (2025). One initiative is expertise-sharing between Hospital Melaka, Hospital Alor Gajah, Hospital Jasin and the KK.
  - These are the state's own claims.
  - Source: [RTM](https://berita.rtm.gov.my/?p=662719)
- A Melaka outlet reports that CCMS in 10 Melaka KK cut average waiting time from about 55 to about 32 minutes, with non-CCMS clinics at 35–50 min. This appears in a search summary only; the figures were not confirmed by a second source (UNVERIFIED) — [Melaka Hari Ini](https://www.melakahariini.my/masa-menunggu-di-klinik-kesihatan-melaka-kini-berkurang/)
- Note: news about "Merlimau clinic" free or deferred-payment treatment refers to the **private clinic of Merlimau ADUN Dr Muhamad Akmal Saleh**, not the government KK — [Sinar Harian](https://www.sinarharian.com.my/ampArticle/239679); [Kosmo](https://www.kosmo.com.my/?p=702846)

### Inferences
- If the Melaka "10 CCMS clinics" report is accurate, the pilot proposal should state whether KK Merlimau is one of them. A CCMS clinic offers data for ETA prediction; a non-CCMS clinic gives the pilot a stronger baseline-improvement story.
- Merlimau is semi-rural with an older population, so the design must include **non-smartphone channels** (SMS, a TV display at the clinic, a counter ticket with a QR code or estimated time). This matches MOH's own stated exception for seniors and people with low digital literacy.

### Gaps
- Daily patient load, clinic category ("Jenis"), staffing, number of MOs, and services at KK Merlimau were not found.
- Whether KK Merlimau runs on CCMS, TPC-OHCIS or a manual system was not found.
- Whether it accepts MySejahtera bookings was not found.
- Public complaints specific to KK Merlimau were not found in these searches.

## 5. Commercial queue-management products in Malaysia and prices

### Takeaway
Local: **Qmed Asia / QueueMed** (KK history, kiosk, smart queue, teleconsult), plus private-clinic vendors such as Clinex. International SaaS ranges from about USD 30/month (Waitwhile) to about USD 430–1,150/month (Qminder). No evidence was found that Qmatic serves Malaysian KK.

### Cited Findings
- Qmed Asia / QueueMed Healthtech Sdn Bhd: Smart & One Queue, online booking, clinical kiosk; targets government and private clinics — [Qmed company profile](https://qmed.asia/en/companyProfile); [Qmed features](https://qmed.asia/en/features); [BioSpectrum Asia, kiosk launch](https://www.biospectrumasia.com/index.php/news/46/20835/malaysian-startup-qmed-asia-launches-innovative-clinical-kiosk.html)
- Clinex (Malaysian clinic software) markets queue systems for Malaysian clinics — [Clinex blog](https://clinexmy.com/blog/how-queue-management-systems-reduce-patient-wait-times-in-malaysian-clinics)
- Software-listing aggregator for queue management in Malaysia — [SoftwareSuggest](https://www.softwaresuggest.com/queue-management-software/malaysia)
- Qmatic: only generic global listings; no link to Malaysian KK found — [G2 Qmatic](https://www.g2.com/products/qmatic/discuss)
- Waitwhile (via Capterra):
  - Free plan for 1 location.
  - Starter about USD 29–31/month (up to 4 locations).
  - Business about USD 49–55/month, per location for 4–10 locations, plus SMS credit of USD 25 per month per location.
  - Enterprise is custom.
  - Sources: [Capterra Waitwhile](https://www.capterra.com/p/152494/Waitwhile/pricing/); [Waitwhile pricing](https://waitwhile.com/pricing/)
- Qminder (via Capterra): Basic about USD 429/month, Business about USD 869/month, Premium about USD 1,149/month. G2 lists Business at USD 789 — [Capterra Qminder](https://www.capterra.com/p/160462/Qminder/pricing/)

### Inferences
- Off-the-shelf SaaS is cheap. A research grant therefore cannot justify "buying a queue system". The research novelty has to come from **ETA prediction under walk-in and emergency disruption, integration with CCMS or MySejahtera, an inclusive design for rural elderly patients, and a rigorous pilot evaluation**.
- Foreign SaaS hosting patient data offshore is likely unacceptable for MOH. A locally hosted, MOH-integrable design (as with MOH's own iQMS stack) is more approvable.

### Gaps
- No Malaysia-specific (RM) pricing was found for Qmed, Qmatic, or local SMS/WhatsApp queue vendors.
- No MOH procurement records for queue systems were found.

## 6. Technical and legal constraints: PDPA 2010, MOH integration and approval

### Takeaway
PDPA 2010 s.3 excludes federal and state governments, so MOH itself is arguably outside PDPA. A **university or vendor processing the data** is not excluded. Health data is "sensitive personal data". The 2024 amendments add mandatory breach notification (in force 1 Jun 2025) and DPO duties. Practically, any KK deployment needs MOH/JKNM approval and alignment with CCMS and MySejahtera. The specific MOH ICT approval process was not found.

### Cited Findings
- PDPA s.3(1): "This Act shall not apply to the Federal Government and State Governments" — [Lawplayer Act 709 s.3](https://lawplayer.com/my/article/act-709/s-3)
- Whether s.3 covers government agencies is debated. Azmi & Associates argue it indirectly covers agencies; another view is that government-owned companies are not covered. There is no case law — [Azmi & Associates](https://www.azmilaw.com/insights/malaysian-personal-data-protection-act-2010-does-it-apply-to-government-agencies/); [Conventus Law](https://conventuslaw.com/report/malaysian-personal-data-protection-act-2010-does/)
- PDPA (Amendment) Act 2024:
  - Biometric data added as sensitive data.
  - Mandatory breach notification to the Commissioner "as soon as practicable" (72 hours under the guideline), and to affected individuals within 7 days of that notice.
  - DPO appointment required.
  - Breach notification and DPO duties in force 1 Jun 2025.
  - Failing to notify can bring a fine of up to RM250,000 and/or 2 years' prison.
  - Sources: [Baker McKenzie](https://insightplus.bakermckenzie.com/bm/data-technology/malaysia-personal-data-protection-amendment-act-2024-to-come-into-force); [Deloitte](https://www.deloitte.com/southeast-asia/en/services/risk-advisory/perspectives/my-pdpa-amendments.html); [PwC](https://www.pwc.com/my/en/assets/publications/2024/pwc-my-pdpa-bills-key-consideration.pdf); [IAPP](https://www.iapp.org/news/a/malaysia-s-pdpa-amendments-delivering-enhanced-data-governance-and-transparency)
- MOH hospitals publish PDPA material (for example, JKN Sabah HKM's PDPA 2010 PDF), which suggests MOH facilities follow PDPA principles in practice — [JKN Sabah PDPA PDF](https://jknsabah.moh.gov.my/hkm/images/PDPA/pdpa-2010.pdf)

### Inferences
- Design for data minimisation. A queue/ETA layer can run on **pseudonymous queue IDs, timestamps and service type**, with no diagnosis, so it largely avoids sensitive health data. Any identity link stays inside CCMS or MySejahtera. This makes approval far easier.
- Approval path (inferred, not verified):
  - JKNM and PKD Jasin endorsement for the pilot.
  - MOH research registration (NMRR) and ethics approval (MREC) for any patient-data or survey study.
  - For integration, coordination with MOH's digital health division / Bahagian Pengurusan Maklumat and the CCMS team.
  - Data hosting in Malaysia (MyGovCloud or a local cloud).

### Gaps
- No MOH document was found specifying approval or integration requirements for third-party systems in KK. Names to verify: the MOH ICT policy, "Dasar Keselamatan ICT KKM", and the MyGovEA / MAMPU requirements.
- The NMRR/MREC requirement for an operational queue pilot was not verified in these searches.
- Whether MOH exposes any CCMS or MySejahtera API to universities is unknown.
