# Egzersiz Planlayıcı (Standalone Edition)

680 egzersizlik sıfır bağımlılıklı 3D WebGL2 oynatıcı, 22 kas grubu, kişisel antrenman programı ve vücut ölçümleri takibi.

- **Canlı Demo (GitHub Pages):** https://melihkarasu.github.io/egzersiz-planlayici/
- **Ana Proje (Monorepo):** [melihkarasu/VibeCodedApps](https://github.com/melihkarasu/VibeCodedApps)
- **API Source:** talktofit-3d-exercises (MIT + gym3d MIT) — monorepoda yerel salt-okunur 3D veri dizini, standalone sürümde GitHub Pages 3D veri kaynağı

## Mimari & Gizlilik Özellikleri
- **Sıfır Backend (Zero-Backend):** Tamamen tarayıcı üzerinde çalışır; kullanıcı verileri VibeRuntime üzerinden yalnızca localStorage içinde saklanır.
- **KVKK & GDPR Uyumu:** Google Fonts CDN veya 3. taraf takip betiği içermez; tüm fontlar (vendor/fonts/*.woff2) yerel olarak paketlenmiştir.

## Lokal Çalıştırma
```bash
npx serve .
```

## Lisans
Bu proje [MIT Lisansı](LICENSE) altında açık kaynak olarak paylaşılmıştır.
