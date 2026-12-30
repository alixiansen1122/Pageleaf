using System.Net.Http;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json;

namespace Pageleaf;

// Network access is initiated only by a click in Settings. No user data leaves the reader.
internal static class Releases
{
    const string Repo="https://github.com/alixiansen1122/Pageleaf/releases/";
    internal sealed record Manifest(string Version,Dictionary<string,string> Files);

    internal static Manifest Validate(byte[] message,byte[] signature)
    {
        using var key=ECDsa.Create();
        using var pem=new StreamReader(typeof(Releases).Assembly.GetManifestResourceStream("Pageleaf.PublicKey")!);
        key.ImportFromPem(pem.ReadToEnd());
        if(!key.VerifyData(message,signature,HashAlgorithmName.SHA256))
            throw new InvalidDataException("发布签名不匹配。请不要运行相应文件。");
        var m=JsonSerializer.Deserialize<Manifest>(message,ReaderStore.Json)??throw new InvalidDataException();
        if(!Version.TryParse(m.Version,out _)||m.Files is null||m.Files.Count==0)throw new InvalidDataException("版本格式无效。");
        return m;
    }
    static async Task<Manifest> Latest()
    {
        using var client=new HttpClient{Timeout=TimeSpan.FromSeconds(22),MaxResponseContentBufferSize=65536};
        client.DefaultRequestHeaders.UserAgent.ParseAdd("Pageleaf/2.4");
        try{
            var data=await client.GetByteArrayAsync(Repo+"latest/download/manifest.json");
            var signature=await client.GetByteArrayAsync(Repo+"latest/download/manifest.sig");
            return Validate(data,signature);
        }catch(HttpRequestException){throw new IOException("未能连接到 GitHub 的正式发行页。请检查网络或稍后重试。");}
    }
    internal static async Task<object> Check(){
        var m=await Latest();
        var local=typeof(Releases).Assembly.GetName().Version!;
        return new {version=m.Version,newer=Version.Parse(m.Version)>local,url=Repo+"tag/v"+m.Version};
    }
    internal static async Task<object> VerifyFile(string path){
        var m=await Latest();
        using var file=File.OpenRead(path);
        var hash=Convert.ToHexString(await SHA256.HashDataAsync(file));
        return new{version=m.Version,match=m.Files.TryGetValue(Path.GetFileName(path),out var expected)&&hash.Equals(expected,StringComparison.OrdinalIgnoreCase)};
    }
}
