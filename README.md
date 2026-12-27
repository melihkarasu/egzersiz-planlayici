# Egzersiz Planlayıcı (Standalone Edition)

680 egzersiz için **sıfır bağımlılıklı** etkileşimli WebGL2 önizleme, 22 kas grubu (TR / EN dil seçimi), ekipman ve aletsiz (vücut ağırlığı) filtreleme, doğru/hatalı form karşılaştırması ve kişisel antrenman programı oluşturucu.

- **Canlı Demo (GitHub Pages):** https://melihkarasu.github.io/egzersiz-planlayici/
- **Ana Proje (Monorepo):** [melihkarasu/VibeCodedApps](https://github.com/melihkarasu/VibeCodedApps)
- **API Source:** talktofit-3d-exercises (MIT + gym3d MIT) — monorepoda yerel salt-okunur 3D veri dizini, standalone sürümde GitHub Pages 3D veri kaynağı

---

## Öne Çıkan Özellikler

- **680 Egzersizlik Etkileşimli Katalog:** Herhangi bir harekete tıkladığınızda, canlı önizleme **tam o hareketin hemen altında** açılır (ayrı bir sabit kutu ekranı kaplamaz).
- **Sıfır Bağımlılıklı WebGL2 Motoru (`player3d.js`):** Three.js veya hiçbir harici JS kütüphanesi kullanmadan doğrudan tarayıcının WebGL2 API'siyle çalışır (`TTF1` ikili hareket formatı, dual-quaternion iskelet kaplama, yüzey kas/hata boyama, ekipman geometrileri, zemin gölgesi, fare/dokunmatik döndürme ve yakınlaştırma).
- **Doğru Hareket / Hatalı Hareket Switch'i:** Tek bir geçiş anahtarıyla doğru form ve yaygın yapılan hatalar arasında anlık karşılaştırma yapın.
- **22 Kas Grubu & TR/EN Dil Seçimi:** Kas çipleri ve kart etiketleri tek tıkla yalnızca **Türkçe** veya **İngilizce** gösterilir; arama kutusu her iki dilde de (ör. `göğüs` / `chest`) eşleşme yapar.
- **Alet Seçimi & Aletsiz Filtre:** `Aletsiz (Vücut Ağırlığı)`, `Dambıl`, `Halter`, `Kablo / Makara`, `Makine`, `Kettlebell`, `Direnç Bandı`, `Barfiks / Bar` ve `Sehpa / Top` kategorileriyle hızlı filtreleme.
- **Kişisel Antrenman Programım:**
  - Çoklu program oluşturma, yeniden adlandırma, silme ve sıralama (`↑` / `↓` / `×`).
  - Varsayılan ekleme: **`2 × 12 • 60 sn`** (hareket bazlı set, tekrar, ağırlık ve dinlenme düzenleme).
  - **Tek Paylaş Menüsü:** Link Kopyala (`#program=...` sunucusuz paylaşım), Yazdır / PDF (`print.css`), Markdown Kopyala, CSV İndir, JSON İndir ve JSON İçe Aktar.

---

## Mimari & Gizlilik

- **Sıfır Backend (Zero-Backend):** Herhangi bir sunucu, üyelik veya veritabanı gerektirmez. Programlarınız `VibeRuntime` üzerinden **yalnızca tarayıcınızın `localStorage` alanında** saklanır.
- **Yerel Fontlar & İzleyici Yok:** Google Fonts CDN, analitik veya reklam betiği içermez; tüm fontlar (`vendor/fonts/*.woff2`) yerel olarak paketlenmiştir.
- **Veri Kaynağı:** 3D hareket ve model dosyaları çalışma anında [talktofit-3d-exercises](https://cihataykas.github.io/talktofit-3d-exercises/) GitHub Pages kaynağından (hata durumunda `raw.githubusercontent.com` yedeğiyle) parça parça (~160 KB/hareket) çekilir.
- **Güvenlik:** `#program=` paylaşım bağlantıları ve JSON içe aktarmalar sıkı şema doğrulaması ve prototype pollution (`__proto__`, `constructor`, `prototype`) korumasına sahiptir. DOM güncellemeleri güvenli yardımcı katmanlarla yapılır (`innerHTML` / `eval` içermez).

> **Uyarı:** Bu uygulama tıbbi tavsiye niteliği taşımaz. Kas vurguları çalışan bölgeleri yaklaşık olarak gösterir.

---

## Dosya Yapısı

```text
index.html          Uygulama arayüzü (MK Studio Mistral teması)
player3d.js         Sıfır bağımlılıklı saf WebGL2 TTF1 oynatıcı
print.css           A4 yazdırma / PDF şablonu
css/app.css         Bileşen ve etkileşim stilleri
js/app.js           Katalog, TR/EN arama, program yönetimi ve paylaşım mantığı
js/vibe-runtime.js  Yerel depolama ve yardımcı ortam katmanı
vendor/fonts/       Yerel olarak paketlenmiş WOFF2 fontlar
```

---

## Lokal Çalıştırma

Herhangi bir statik sunucuyla doğrudan çalıştırabilirsiniz:

```bash
npx serve .
```

Ardından tarayıcıda gösterilen yerel adresi açın.

---

## Lisans

Bu proje [MIT Lisansı](LICENSE) altında açık kaynak olarak paylaşılmıştır.

- **3D egzersiz hareketleri ve vücut modelleri:** `talktofit-3d-exercises` — MIT License, Copyright (c) Cihat Aykas.
- **Spor salonu makineleri ve sehpalar (`equipment/gym-*`):** `gym3d` — MIT License, Copyright (c) devteamdrew.
- *TalktoFit adı ve logosu lisans kapsamı dışındadır ve bu projede kullanılmamıştır.*
