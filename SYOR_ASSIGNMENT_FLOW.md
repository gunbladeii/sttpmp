# Aliran Assign Syor kepada Bahagian / JPN

## Ringkasan Senibina

> **Satu syor → banyak pihak** — sistem TIDAK menduplikasi rekod syor.
> Sistem menggunakan jadual `status_tracking` sebagai jambatan antara syor dan pihak yang diassign.

---

## 1. Semasa Cipta Syor (Peneraju Pencipta)

### Apa yang berlaku di sebalik tabir:

```
[Peneraju klik "Hantar"]
        │
        ▼
INSERT syor (1 rekod)
  ─ title, description, priority, due_date, dll
  ─ assigned_to_department = NULL  ← deprecated, tidak digunakan lagi
  ─ assigned_to_jpn        = NULL  ← deprecated, tidak digunakan lagi
        │
        ▼
INSERT status_tracking (1 rekod PER Bahagian/JPN dipilih)
  ─ syor_id       = ID syor yang baru dicipta
  ─ department_id = ID Bahagian (atau NULL jika JPN)
  ─ jpn_id        = ID JPN (atau NULL jika Bahagian)
  ─ status        = 'belum_selesai'
  ─ weight        = 0
```

### Contoh: Peneraju assign kepada 3 Bahagian

| `syor` table | `status_tracking` table |
|---|---|
| `id: ABC` | `id: 001, syor_id: ABC, department_id: Bahagian-A, status: belum_selesai` |
| (1 rekod) | `id: 002, syor_id: ABC, department_id: Bahagian-B, status: belum_selesai` |
| | `id: 003, syor_id: ABC, department_id: Bahagian-C, status: belum_selesai` |

**Jawapan kepada soalan anda:** TIDAK ada syor standalone diasingkan ikut Bahagian/JPN.
Hanya **SATU rekod syor** wujud. Ia dikongsi — yang berbeza ialah entri `status_tracking` masing-masing.

---

## 2. Bagaimana Bahagian/JPN "Terima" Syor

Dalam halaman `/syor` (senarai syor), sistem menapis berdasarkan peranan:

### `penyelaras_bahagian`

```
1. Query status_tracking WHERE department_id = user.department_id
   → Dapat senarai syor_id yang berkaitan
2. Query syor WHERE id IN (senarai syor_id tadi)
   → Bahagian hanya nampak syor yang diassign kepada mereka
```

### `penyelaras_jpn` / `penyelaras_jnn`

```
1. Query status_tracking WHERE jpn_id = user.jpn_id
   → Dapat senarai syor_id yang berkaitan
2. Query syor WHERE id IN (senarai syor_id tadi)
```

### `peneraju_pemeriksaan`

```
Query syor WHERE created_by IN (user-user dalam sektor yang sama)
→ Nampak SEMUA syor yang dicipta dalam sektornya
→ Termasuk entri status_tracking daripada SEMUA pihak yang diassign
```

### `admin`

```
Nampak SEMUA syor tanpa penapis
```

---

## 3. Aliran Respons (Penyelaras Kemaskini Status)

Apabila Penyelaras Bahagian/JPN buat maklum balas:

```
[Penyelaras isi komen + status → klik Simpan]
        │
        ▼
INSERT status_tracking (rekod BARU — bukan update rekod lama)
  ─ syor_id       = ID syor yang sama
  ─ department_id = department_id pengguna
  ─ jpn_id        = NULL
  ─ status        = (belum_selesai / dalam_tindakan / selesai)
  ─ weight        = (0 / 0.5 / 1.0)
  ─ comments      = teks maklum balas
  ─ updated_by    = ID pengguna
        │
        ▼
Trigger automatik: create_notification_on_status_change
  → Hantar notifikasi bell kepada pencipta syor
        │
        ▼
Notifikasi email dihantar (API /api/syor/notify)
```

> Setiap kemaskini adalah **rekod baharu** (bukan overwrite), membina sejarah tindakan lengkap.

---

## 4. Apa Peneraju Nampak (Paparan Detail Syor)

Dalam `/syor/[id]`, Peneraju nampak satu syor dengan **semua entri status_tracking** dari semua pihak:

```
Syor: "Tingkatkan kualiti pengajaran ..."
│
├── Bahagian A  → [selesai]  "Telah dilaksanakan..."  (Jan 10)
├── Bahagian A  → [dalam_tindakan] "Sedang proses..." (Jan 5)
├── Bahagian B  → [belum_selesai] "—"                 (Jan 1, initial)
└── Bahagian C  → [belum_selesai] "—"                 (Jan 1, initial)
```

Senarai dipapar ikut `updated_at` descending — terkini di atas.

---

## 5. Peraturan & Kekangan DB

| Peraturan | Penjelasan |
|---|---|
| Bahagian ATAU JPN, bukan kedua | UI block + DB CHECK constraint `check_tracking_assignment` |
| Boleh pilih berbilang Bahagian | Ya — satu status_tracking per Bahagian |
| Boleh pilih berbilang JPN | Ya — satu status_tracking per JPN |
| Sama Bahagian boleh diassign dua kali? | **Tidak** — UNIQUE constraint `unique_syor_department(syor_id, department_id)` |
| Status weight dikira auto | DB trigger `trigger_calculate_weight` — selesai=1.0, dalam_tindakan=0.5, belum=0 |

---

## 6. Diagram Ringkas

```
                    ┌─────────────────────────────┐
                    │  syor (1 rekod)              │
                    │  id: ABC                     │
                    │  title: "..."                │
                    │  created_by: Peneraju        │
                    └──────────────┬──────────────┘
                                   │ syor_id = ABC
                    ┌──────────────┴──────────────┐
                    │                             │
          ┌─────────▼──────────┐    ┌─────────────▼──────────┐
          │ status_tracking    │    │ status_tracking         │
          │ department_id: A   │    │ department_id: B        │
          │ status: selesai    │    │ status: belum_selesai   │
          │ (Bahagian A views) │    │ (Bahagian B views)      │
          └────────────────────┘    └─────────────────────────┘
```

---

## 7. Kesimpulan

| Soalan | Jawapan |
|---|---|
| Adakah syor diduplikasi per Bahagian/JPN? | **Tidak** — satu syor, banyak status_tracking |
| Macam mana Bahagian/JPN terima syor? | Sistem tapis senarai syor berdasarkan `status_tracking.department_id` atau `jpn_id` user |
| Peneraju nampak semua atau sebahagian? | Semua syor dalam sektornya + semua respons dari semua pihak |
| Boleh Bahagian nampak respons Bahagian lain? | Tidak — mereka nampak syor yang sama tapi hanya entri berkaitan mereka yang editable |
