export const teks = {
  placeholder: 'Kerangka halaman. Fitur belum tersedia pada tahap ini.',
  homeLink: 'Kembali ke halaman awal',
  ui: {
    loading: 'Memuat',
    retry: 'Coba lagi',
    close: 'Tutup',
  },
  pages: {
    start: {
      title: 'Mulai Pesanan',
      heading: 'Pesan dari mejamu',
      description: 'Pilih makanan dan minuman langsung dari meja kamu.',
      nameLabel: 'Nama panggilan',
      nameHelp: 'Maksimal 40 karakter.',
      nameRequired: 'Isi nama panggilan kamu dulu.',
      nameTooLong: 'Nama panggilan maksimal 40 karakter.',
      tableLegend: 'Meja kamu',
      tableLabel: 'Pilih meja',
      tablePlaceholder: 'Pilih meja yang tersedia',
      tableRequired: 'Pilih meja sebelum mulai memesan.',
      tableChange: 'Ubah meja',
      submit: 'Mulai pesan',
      invalidTableCode:
        'Tautan meja tidak valid atau meja sudah tidak aktif. Pilih meja yang tersedia.',
      tableCodeCheckFailed:
        'Kode meja belum bisa diperiksa. Kamu bisa memilih meja secara manual.',
      savedTableUnavailable:
        'Meja yang tersimpan sudah tidak aktif. Pilih meja lain untuk melanjutkan.',
      cafeMissingTitle: 'Data kafe belum tersedia',
      cafeMissingDescription:
        'Informasi kafe belum ditemukan. Coba muat ulang beberapa saat lagi.',
      cafeLoadErrorTitle: 'Informasi kafe gagal dimuat',
      cafeLoadErrorDescription: 'Periksa koneksi, lalu coba muat ulang informasi kafe.',
      tablesLoadErrorTitle: 'Daftar meja gagal dimuat',
      tablesLoadErrorDescription: 'Periksa koneksi, lalu coba muat ulang daftar meja.',
      noTablesTitle: 'Belum ada meja aktif',
      noTablesDescription:
        'Saat ini belum ada meja yang bisa dipilih. Coba muat ulang daftar meja.',
      loadingCafe: 'Memuat informasi kafe...',
      loadingTables: 'Memuat daftar meja...',
      validatingCode: 'Memeriksa kode meja...',
      sessionSaveError:
        'Sesi belum bisa disimpan di perangkat ini. Coba lagi setelah memeriksa pengaturan penyimpanan browser.',
    },
    menu: {
      title: 'Menu',
      heading: 'Katalog menu',
    },
    cart: {
      title: 'Keranjang',
      heading: 'Keranjang dan checkout',
    },
    status: {
      title: 'Status Pesanan',
      heading: 'Status pesanan',
    },
    receipt: {
      title: 'Nota',
      heading: 'Nota pesanan',
    },
    adminLogin: {
      title: 'Masuk',
      heading: 'Masuk dashboard',
    },
    adminOrders: {
      title: 'Pesanan',
      heading: 'Pesanan',
    },
    adminWaiter: {
      title: 'Permintaan Pelayan',
      heading: 'Permintaan pelayan',
    },
    adminMenu: {
      title: 'Manajemen Menu',
      heading: 'Manajemen menu',
    },
    adminFeedback: {
      title: 'Rating dan Masukan',
      heading: 'Rating dan masukan',
    },
    adminSettings: {
      title: 'Pengaturan',
      heading: 'Pengaturan',
    },
    invalid: {
      title: 'Tautan Tidak Valid',
      heading: 'Tautan tidak valid',
      description: 'Periksa kembali alamat yang dibuka, lalu kembali ke halaman awal.',
    },
  },
  session: {
    missing: 'Isi nama dan pilih meja dulu sebelum membuka halaman itu.',
    storageUnavailable:
      'Penyimpanan sesi tidak bisa diakses. Aktifkan penyimpanan browser, lalu coba lagi.',
  },
} as const
