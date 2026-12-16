// Chinese names for the provinces and cities of FXL's China list (the database holds Arabic and English only).
// Cities are keyed by "Province|City" because some English names repeat (Suzhou, Taizhou, Fuzhou, Yichun, Yulin).

export const PROVINCE_ZH: Record<string, string> = {
  Municipalities: '直辖市', Zhejiang: '浙江', Fujian: '福建', Shandong: '山东', Guangdong: '广东', Shaanxi: '陕西',
  'Inner Mongolia': '内蒙古', 'Special Administrative Regions': '特别行政区', Heilongjiang: '黑龙江', Liaoning: '辽宁',
  Yunnan: '云南', Anhui: '安徽', Hunan: '湖南', Jiangsu: '江苏', Hubei: '湖北', Guizhou: '贵州', Xinjiang: '新疆',
  Jiangxi: '江西', Henan: '河南', Tibet: '西藏', Jilin: '吉林', Hebei: '河北', Hainan: '海南', Guangxi: '广西',
  Sichuan: '四川', Gansu: '甘肃', Qinghai: '青海', Shanxi: '山西', Ningxia: '宁夏',
};

const CITIES: Record<string, Record<string, string>> = {
  Municipalities: { Shanghai: '上海', Chongqing: '重庆', Tianjin: '天津', Beijing: '北京' },
  Zhejiang: { Ningbo: '宁波', Yiwu: '义乌', Lishui: '丽水', Taizhou: '台州', Zhoushan: '舟山', Quzhou: '衢州', Shaoxing: '绍兴', Huzhou: '湖州', Jiaxing: '嘉兴', Wenzhou: '温州', Hangzhou: '杭州' },
  Fujian: { Xiamen: '厦门', Ningde: '宁德', Longyan: '龙岩', Nanping: '南平', Zhangzhou: '漳州', Quanzhou: '泉州', Sanming: '三明', Putian: '莆田', Fuzhou: '福州' },
  Shandong: { Qingdao: '青岛', Heze: '菏泽', Binzhou: '滨州', Liaocheng: '聊城', Dezhou: '德州', Linyi: '临沂', Rizhao: '日照', Weihai: '威海', "Tai'an": '泰安', Jining: '济宁', Weifang: '潍坊', Yantai: '烟台', Dongying: '东营', Zaozhuang: '枣庄', Zibo: '淄博', Jinan: '济南' },
  Guangdong: { Guangzhou: '广州', Shenzhen: '深圳', Foshan: '佛山', Dongguan: '东莞', Yunfu: '云浮', Jieyang: '揭阳', Chaozhou: '潮州', Zhongshan: '中山', Qingyuan: '清远', Yangjiang: '阳江', Heyuan: '河源', Shanwei: '汕尾', Meizhou: '梅州', Huizhou: '惠州', Zhaoqing: '肇庆', Maoming: '茂名', Zhanjiang: '湛江', Jiangmen: '江门', Shantou: '汕头', Zhuhai: '珠海', Shaoguan: '韶关' },
  Shaanxi: { Shangluo: '商洛', Ankang: '安康', Yulin: '榆林', Hanzhong: '汉中', "Yan'an": '延安', Weinan: '渭南', Xianyang: '咸阳', Baoji: '宝鸡', Tongchuan: '铜川', "Xi'an": '西安' },
  'Inner Mongolia': { Alxa: '阿拉善', 'Xilin Gol': '锡林郭勒', Hinggan: '兴安', Ulanqab: '乌兰察布', Bayannur: '巴彦淖尔', Hulunbuir: '呼伦贝尔', Ordos: '鄂尔多斯', Tongliao: '通辽', Chifeng: '赤峰', Wuhai: '乌海', Baotou: '包头', Hohhot: '呼和浩特' },
  'Special Administrative Regions': { Macau: '澳门', 'Hong Kong': '香港' },
  Heilongjiang: { "Daxing'anling": '大兴安岭', Suihua: '绥化', Heihe: '黑河', Mudanjiang: '牡丹江', Qitaihe: '七台河', Jiamusi: '佳木斯', Yichun: '伊春', Daqing: '大庆', Shuangyashan: '双鸭山', Hegang: '鹤岗', Jixi: '鸡西', Qiqihar: '齐齐哈尔', Harbin: '哈尔滨' },
  Liaoning: { Huludao: '葫芦岛', Chaoyang: '朝阳', Tieling: '铁岭', Panjin: '盘锦', Liaoyang: '辽阳', Fuxin: '阜新', Yingkou: '营口', Jinzhou: '锦州', Dandong: '丹东', Benxi: '本溪', Fushun: '抚顺', Anshan: '鞍山', Dalian: '大连', Shenyang: '沈阳' },
  Yunnan: { Diqing: '迪庆', Nujiang: '怒江', Dehong: '德宏', Dali: '大理', Xishuangbanna: '西双版纳', Wenshan: '文山', Honghe: '红河', Chuxiong: '楚雄', Lincang: '临沧', "Pu'er": '普洱', Lijiang: '丽江', Zhaotong: '昭通', Baoshan: '保山', Yuxi: '玉溪', Qujing: '曲靖', Kunming: '昆明' },
  Anhui: { Xuancheng: '宣城', Chizhou: '池州', Bozhou: '亳州', "Lu'an": '六安', Suzhou: '宿州', Fuyang: '阜阳', Chuzhou: '滁州', Huangshan: '黄山', Anqing: '安庆', Tongling: '铜陵', Huaibei: '淮北', "Ma'anshan": '马鞍山', Huainan: '淮南', Bengbu: '蚌埠', Wuhu: '芜湖', Hefei: '合肥' },
  Hunan: { Xiangxi: '湘西', Loudi: '娄底', Huaihua: '怀化', Yongzhou: '永州', Chenzhou: '郴州', Yiyang: '益阳', Zhangjiajie: '张家界', Changde: '常德', Yueyang: '岳阳', Shaoyang: '邵阳', Hengyang: '衡阳', Xiangtan: '湘潭', Zhuzhou: '株洲', Changsha: '长沙' },
  Jiangsu: { Suqian: '宿迁', Taizhou: '泰州', Zhenjiang: '镇江', Yangzhou: '扬州', Yancheng: '盐城', "Huai'an": '淮安', Lianyungang: '连云港', Nantong: '南通', Suzhou: '苏州', Changzhou: '常州', Xuzhou: '徐州', Wuxi: '无锡', Nanjing: '南京' },
  Hubei: { Enshi: '恩施', Suizhou: '随州', Xianning: '咸宁', Huanggang: '黄冈', Jingzhou: '荆州', Xiaogan: '孝感', Jingmen: '荆门', Ezhou: '鄂州', Xiangyang: '襄阳', Yichang: '宜昌', Shiyan: '十堰', Huangshi: '黄石', Wuhan: '武汉' },
  Guizhou: { Qiannan: '黔南', Qiandongnan: '黔东南', Qianxinan: '黔西南', Tongren: '铜仁', Bijie: '毕节', Anshun: '安顺', Zunyi: '遵义', Liupanshui: '六盘水', Guiyang: '贵阳' },
  Xinjiang: { Altay: '阿勒泰', Tacheng: '塔城', Ili: '伊犁', Hotan: '和田', Kashgar: '喀什', Kizilsu: '克孜勒苏', Aksu: '阿克苏', Bayingolin: '巴音郭楞', Bortala: '博尔塔拉', Changji: '昌吉', Hami: '哈密', Turpan: '吐鲁番', Karamay: '克拉玛依', 'Ürümqi': '乌鲁木齐' },
  Jiangxi: { Shangrao: '上饶', Fuzhou: '抚州', Yichun: '宜春', "Ji'an": '吉安', Ganzhou: '赣州', Yingtan: '鹰潭', Xinyu: '新余', Jiujiang: '九江', Pingxiang: '萍乡', Jingdezhen: '景德镇', Nanchang: '南昌' },
  Henan: { Jiyuan: '济源', Zhumadian: '驻马店', Zhoukou: '周口', Xinyang: '信阳', Shangqiu: '商丘', Nanyang: '南阳', Sanmenxia: '三门峡', Luohe: '漯河', Xuchang: '许昌', Puyang: '濮阳', Jiaozuo: '焦作', Xinxiang: '新乡', Hebi: '鹤壁', Anyang: '安阳', Pingdingshan: '平顶山', Luoyang: '洛阳', Kaifeng: '开封', Zhengzhou: '郑州' },
  Tibet: { Ngari: '阿里', Nagqu: '那曲', Shannan: '山南', Nyingchi: '林芝', Qamdo: '昌都', Shigatse: '日喀则', Lhasa: '拉萨' },
  Jilin: { Yanbian: '延边', Baicheng: '白城', Songyuan: '松原', Baishan: '白山', Tonghua: '通化', Liaoyuan: '辽源', Siping: '四平', Jilin: '吉林', Changchun: '长春' },
  Hebei: { Hengshui: '衡水', Langfang: '廊坊', Cangzhou: '沧州', Chengde: '承德', Zhangjiakou: '张家口', Baoding: '保定', Xingtai: '邢台', Handan: '邯郸', Qinhuangdao: '秦皇岛', Tangshan: '唐山', Shijiazhuang: '石家庄' },
  Hainan: { Danzhou: '儋州', Sansha: '三沙', Sanya: '三亚', Haikou: '海口' },
  Guangxi: { Chongzuo: '崇左', Laibin: '来宾', Hechi: '河池', Hezhou: '贺州', Baise: '百色', Yulin: '玉林', Guigang: '贵港', Qinzhou: '钦州', Fangchenggang: '防城港', Beihai: '北海', Wuzhou: '梧州', Guilin: '桂林', Liuzhou: '柳州', Nanning: '南宁' },
  Sichuan: { Liangshan: '凉山', 'Garzê': '甘孜', Ngawa: '阿坝', Ziyang: '资阳', Bazhong: '巴中', "Ya'an": '雅安', Dazhou: '达州', "Guang'an": '广安', Yibin: '宜宾', Meishan: '眉山', Nanchong: '南充', Leshan: '乐山', Neijiang: '内江', Suining: '遂宁', Guangyuan: '广元', Mianyang: '绵阳', Deyang: '德阳', Luzhou: '泸州', Panzhihua: '攀枝花', Zigong: '自贡', Chengdu: '成都' },
  Gansu: { Gannan: '甘南', Linxia: '临夏', Longnan: '陇南', Dingxi: '定西', Qingyang: '庆阳', Jiuquan: '酒泉', Pingliang: '平凉', Zhangye: '张掖', Wuwei: '武威', Tianshui: '天水', Baiyin: '白银', Jinchang: '金昌', Jiayuguan: '嘉峪关', Lanzhou: '兰州' },
  Qinghai: { Haixi: '海西', Yushu: '玉树', Golog: '果洛', Hainan: '海南州', Huangnan: '黄南', Haibei: '海北', Haidong: '海东', Xining: '西宁' },
  Shanxi: { Yuncheng: '运城', Linfen: '临汾', Jincheng: '晋城', Changzhi: '长治', Jinzhong: '晋中', 'Lüliang': '吕梁', Yangquan: '阳泉', Xinzhou: '忻州', Shuozhou: '朔州', Datong: '大同', Taiyuan: '太原' },
  Ningxia: { Zhongwei: '中卫', Guyuan: '固原', Wuzhong: '吴忠', Shizuishan: '石嘴山', Yinchuan: '银川' },
};

/** Chinese name of a China city, or null when it is not on the list. */
export function cityZh(province: string | null | undefined, city: string | null | undefined): string | null {
  if (!city) return null;
  if (province && CITIES[province]?.[city]) return CITIES[province][city];
  for (const p of Object.values(CITIES)) if (p[city]) return p[city];
  return null;
}
