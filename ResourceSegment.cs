namespace Pageleaf;

// WebView2 can ask for a stream's position and seek backwards during media decoding.
internal sealed class ResourceSegment : Stream
{
    readonly Stream file;
    readonly long start;
    public ResourceSegment(Stream file,long first,long length){
        this.file=file;start=first;Length=length;file.Position=first;
    }
    public override bool CanRead=>true;
    public override bool CanSeek=>true;
    public override bool CanWrite=>false;
    public override long Length {get;}
    public override long Position{
        get=>file.Position-start;
        set{if(value<0||value>Length)throw new IOException("附件偏移超出范围");file.Position=start+value;}
    }
    public override int Read(byte[] buffer,int offset,int count)=>file.Read(buffer,offset,(int)Math.Min(Length-Position,count));
    public override long Seek(long offset,SeekOrigin origin){
        Position=checked((origin switch{SeekOrigin.Begin=>0,SeekOrigin.Current=>Position,SeekOrigin.End=>Length,_=>throw new ArgumentException()})+offset);
        return Position;
    }
    public override void Flush(){}
    public override void SetLength(long value)=>throw new NotSupportedException();
    public override void Write(byte[] buffer,int offset,int count)=>throw new NotSupportedException();
    protected override void Dispose(bool disposing){if(disposing)file.Dispose();base.Dispose(disposing);}
}
