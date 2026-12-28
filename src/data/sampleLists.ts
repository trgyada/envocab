import type { PartOfSpeech, Word, WordList } from '../types';

type Row = [string, PartOfSpeech, string, string, string, string];

// Yalnızca deneme hesabında kullanılır
const verbs: Row[] = [
  ['abandon', 'v', 'terk etmek, bırakmak', 'desert, give up', 'The team abandoned the project after funding was cut.', 'Fon kesilince ekip projeyi bıraktı.'],
  ['acquire', 'v', 'edinmek, elde etmek', 'obtain, gain', 'Children acquire language without formal teaching.', 'Çocuklar dili resmi bir eğitim almadan edinir.'],
  ['allocate', 'v', 'tahsis etmek, ayırmak', 'assign, distribute', 'The ministry allocated more money to rural schools.', 'Bakanlık kırsal okullara daha fazla para ayırdı.'],
  ['assess', 'v', 'değerlendirmek', 'evaluate, judge', 'Doctors assessed the risk before the operation.', 'Doktorlar ameliyattan önce riski değerlendirdi.'],
  ['attribute', 'v', 'atfetmek, bağlamak', 'ascribe, credit', 'Researchers attribute the decline to climate change.', 'Araştırmacılar düşüşü iklim değişikliğine bağlıyor.'],
  ['challenge', 'v', 'karşı çıkmak, meydan okumak', 'dispute, question', 'New evidence challenges the traditional view.', 'Yeni kanıtlar geleneksel görüşe karşı çıkıyor.'],
  ['conduct', 'v', 'yürütmek, yapmak', 'carry out, perform', 'They conducted interviews with sixty patients.', 'Altmış hastayla görüşme yaptılar.'],
  ['contradict', 'v', 'çelişmek', 'conflict with, oppose', 'The second study contradicts the first one.', 'İkinci çalışma birincisiyle çelişiyor.'],
  ['decline', 'v', 'azalmak, düşmek', 'decrease, diminish', 'Birth rates have declined steadily since 1990.', 'Doğum oranları 1990’dan beri düzenli olarak azaldı.'],
  ['derive', 'v', 'türemek, kaynaklanmak', 'originate, stem', 'The word derives from Latin.', 'Sözcük Latinceden türemiştir.'],
  ['distinguish', 'v', 'ayırt etmek', 'differentiate, separate', 'Few people can distinguish the two species.', 'Çok az kişi bu iki türü ayırt edebilir.'],
  ['emphasize', 'v', 'vurgulamak', 'stress, highlight', 'The author emphasizes the role of early education.', 'Yazar erken eğitimin rolünü vurguluyor.'],
  ['enhance', 'v', 'geliştirmek, artırmak', 'improve, boost', 'Regular sleep enhances memory.', 'Düzenli uyku belleği güçlendirir.'],
  ['exceed', 'v', 'aşmak', 'surpass, go beyond', 'Demand exceeded supply last winter.', 'Geçen kış talep arzı aştı.'],
  ['imply', 'v', 'ima etmek, anlamına gelmek', 'suggest, indicate', 'The results imply a strong link between diet and mood.', 'Sonuçlar beslenme ile ruh hali arasında güçlü bir bağa işaret ediyor.'],
  ['maintain', 'v', 'sürdürmek, korumak', 'preserve, sustain', 'It is difficult to maintain a constant temperature.', 'Sabit bir sıcaklığı korumak zordur.'],
  ['neglect', 'v', 'ihmal etmek', 'ignore, overlook', 'Earlier studies neglected the effect of age.', 'Önceki çalışmalar yaşın etkisini ihmal etti.'],
  ['obtain', 'v', 'elde etmek', 'get, acquire', 'Samples were obtained from three rivers.', 'Örnekler üç nehirden elde edildi.'],
  ['prevent', 'v', 'önlemek, engellemek', 'avoid, stop', 'Vaccines prevent millions of deaths each year.', 'Aşılar her yıl milyonlarca ölümü önler.'],
  ['reveal', 'v', 'ortaya çıkarmak, açığa vurmak', 'disclose, show', 'The survey revealed a sharp difference between regions.', 'Anket bölgeler arasında keskin bir fark ortaya çıkardı.'],
];

const others: Row[] = [
  ['abundant', 'adj', 'bol, bereketli', 'plentiful, ample', 'Water is abundant in the northern valleys.', 'Kuzey vadilerinde su boldur.'],
  ['accurate', 'adj', 'doğru, kesin', 'precise, exact', 'Accurate data is essential for planning.', 'Planlama için doğru veri şarttır.'],
  ['adverse', 'adj', 'olumsuz, zararlı', 'harmful, unfavourable', 'The drug has few adverse effects.', 'İlacın olumsuz etkisi azdır.'],
  ['approximately', 'adv', 'yaklaşık olarak', 'roughly, about', 'Approximately half of the sample was female.', 'Örneklemin yaklaşık yarısı kadındı.'],
  ['consequently', 'adv', 'sonuç olarak', 'therefore, as a result', 'The harvest failed; consequently, prices rose.', 'Hasat başarısız oldu, sonuç olarak fiyatlar yükseldi.'],
  ['controversial', 'adj', 'tartışmalı', 'disputed, debatable', 'The theory remains controversial.', 'Kuram hâlâ tartışmalıdır.'],
  ['crucial', 'adj', 'çok önemli, hayati', 'vital, essential', 'The first hour after an accident is crucial.', 'Kazadan sonraki ilk saat hayatidir.'],
  ['deliberately', 'adv', 'kasten, bilerek', 'intentionally, on purpose', 'The fire was started deliberately.', 'Yangın kasten çıkarıldı.'],
  ['evidence', 'n', 'kanıt, delil', 'proof, support', 'There is no evidence of life on the planet.', 'Gezegende yaşam olduğuna dair kanıt yok.'],
  ['feasible', 'adj', 'uygulanabilir, yapılabilir', 'practical, viable', 'Solar power is now a feasible option for small towns.', 'Güneş enerjisi artık küçük kasabalar için uygulanabilir bir seçenek.'],
  ['gradually', 'adv', 'yavaş yavaş, kademeli olarak', 'progressively, step by step', 'The symptoms gradually disappeared.', 'Belirtiler yavaş yavaş kayboldu.'],
  ['impact', 'n', 'etki', 'effect, influence', 'Tourism has a major impact on the coast.', 'Turizmin kıyı üzerinde büyük bir etkisi var.'],
  ['inevitable', 'adj', 'kaçınılmaz', 'unavoidable, certain', 'Some delay was inevitable.', 'Bir miktar gecikme kaçınılmazdı.'],
  ['nevertheless', 'adv', 'yine de, buna rağmen', 'however, even so', 'The sample was small; nevertheless, the trend was clear.', 'Örneklem küçüktü, yine de eğilim açıktı.'],
  ['obstacle', 'n', 'engel', 'barrier, hindrance', 'Cost is the main obstacle to wider use.', 'Yaygın kullanımın önündeki başlıca engel maliyettir.'],
  ['prominent', 'adj', 'önde gelen, belirgin', 'notable, leading', 'She became a prominent figure in linguistics.', 'Dilbilimde önde gelen bir isim oldu.'],
  ['reluctant', 'adj', 'isteksiz', 'unwilling, hesitant', 'Farmers were reluctant to change their methods.', 'Çiftçiler yöntemlerini değiştirmeye isteksizdi.'],
  ['severe', 'adj', 'şiddetli, ağır', 'serious, extreme', 'The region suffered a severe drought.', 'Bölge şiddetli bir kuraklık yaşadı.'],
  ['subsequent', 'adj', 'sonraki, izleyen', 'following, later', 'Subsequent tests confirmed the result.', 'Sonraki testler sonucu doğruladı.'],
  ['substantial', 'adj', 'önemli miktarda, büyük', 'considerable, significant', 'A substantial part of the budget goes to health.', 'Bütçenin önemli bir kısmı sağlığa gidiyor.'],
];

const toList = (id: string, title: string, rows: Row[]): WordList => ({
  id,
  title,
  language: 'en',
  createdAt: new Date(),
  updatedAt: new Date(),
  words: rows.map(
    ([english, partOfSpeech, turkish, synonyms, exampleSentence, exampleTranslation]): Word => ({
      id: `${id}-${english}`,
      english,
      partOfSpeech,
      turkish,
      synonyms: synonyms.split(', '),
      exampleSentence,
      exampleTranslation,
      exampleLang: 'en',
      mastery: 0,
      correctCount: 0,
      incorrectCount: 0,
    })
  ),
});

export const createSampleLists = (): WordList[] => [
  toList('ornek-fiiller', 'Örnek: Akademik fiiller', verbs),
  toList('ornek-sifatlar', 'Örnek: Sıfat, zarf ve isimler', others),
];
