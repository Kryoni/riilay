// Windows' share sheet is a user-controlled UI. This helper never selects a recipient.
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Windows.Forms;
using System.Threading.Tasks;
using Windows.ApplicationModel.DataTransfer;
using Windows.Storage;

[DataContract]
public class SharePayload {
    [DataMember] public string text;
    [DataMember] public string file;
}

public class riilayShare : Form {
    private SharePayload payload;
    private DataTransferManager manager;
    private Timer expiry;
    private Windows.Foundation.TypedEventHandler<DataTransferManager, DataRequestedEventArgs> requestHandler;
    private Windows.Foundation.TypedEventHandler<DataTransferManager, TargetApplicationChosenEventArgs> chosenHandler;
    private static readonly Guid ManagerId = new Guid("A5CAEE9B-8708-49D1-8D36-67D25A8DA00C");

    [ComImport, Guid("3A3DCD6C-3EAB-43DC-BCDE-45671CE800C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ManagerInterop {
        DataTransferManager GetForWindow(IntPtr window, ref Guid id);
        void ShowShareUIForWindow(IntPtr window);
    }

    [STAThread]
    public static int Main(string[] args) {
        try {
            SharePayload data;
            using (var input = Console.OpenStandardInput())
                data = (SharePayload)new DataContractJsonSerializer(typeof(SharePayload)).ReadObject(input);
            if (data == null || (data.text ?? "").Length > 32000 || (String.IsNullOrEmpty(data.file) && String.IsNullOrEmpty(data.text))) throw new ArgumentException();
            if (!String.IsNullOrEmpty(data.file) && (!Path.IsPathRooted(data.file) || !File.Exists(data.file))) throw new ArgumentException();
            if (args.Length == 1 && args[0] == "--check-data") {
                var package = CreatePackage(data).GetAwaiter().GetResult();
                var view = package.GetView();
                if (!String.IsNullOrEmpty(data.file)) {
                    var items = view.GetStorageItemsAsync().AsTask().GetAwaiter().GetResult();
                    if (items.Count != 1 || items[0].Path != data.file) throw new InvalidOperationException();
                } else if (Uri.IsWellFormedUriString(data.text, UriKind.Absolute)) {
                    if (view.GetWebLinkAsync().AsTask().GetAwaiter().GetResult().AbsoluteUri != new Uri(data.text).AbsoluteUri) throw new InvalidOperationException();
                } else if (view.GetTextAsync().AsTask().GetAwaiter().GetResult() != data.text) throw new InvalidOperationException();
                Console.WriteLine("VERIFIED"); return 0;
            }
            Application.EnableVisualStyles();
            Application.Run(new riilayShare(data, args));
            return 0;
        } catch { Console.Error.WriteLine("Windows could not open the share sheet."); return 1; }
    }

    private riilayShare(SharePayload data, string[] args) {
        payload = data; Text = "riilay"; ShowInTaskbar = false; FormBorderStyle = FormBorderStyle.None;
        Opacity = 0; Width = 1; Height = 1; StartPosition = FormStartPosition.Manual;
        int x, y;
        if (args.Length == 2 && Int32.TryParse(args[0], out x) && Int32.TryParse(args[1], out y)) Location = new System.Drawing.Point(x, y);
        expiry = new Timer { Interval = 120000 };
        expiry.Tick += (s, e) => Close();
    }

    protected override void OnShown(EventArgs e) {
        base.OnShown(e);
        try {
            var factory = (ManagerInterop)WindowsRuntimeMarshal.GetActivationFactory(typeof(DataTransferManager));
            var id = ManagerId; manager = factory.GetForWindow(Handle, ref id);
            requestHandler = ProvideData;
            chosenHandler = (s, a) => { expiry.Stop(); expiry.Interval = 15000; expiry.Start(); };
            manager.DataRequested += requestHandler;
            manager.TargetApplicationChosen += chosenHandler;
            factory.ShowShareUIForWindow(Handle);
            Console.WriteLine("READY"); Console.Out.Flush(); expiry.Start();
        } catch { Console.Error.WriteLine("Windows could not open the share sheet."); Environment.ExitCode = 1; Close(); }
    }

    private async void ProvideData(DataTransferManager sender, DataRequestedEventArgs args) {
        var pending = args.Request.GetDeferral();
        try {
            args.Request.Data = await CreatePackage(payload);
            Console.WriteLine("PREPARED"); Console.Out.Flush();
        } catch { args.Request.FailWithDisplayText("riilay could not prepare this item. Try Copy or Download."); Console.WriteLine("PREPARE_FAILED"); Console.Out.Flush(); }
        finally { pending.Complete(); }
    }

    private static async Task<DataPackage> CreatePackage(SharePayload data) {
        var package = new DataPackage(); package.Properties.Title = "riilay";
        if (!String.IsNullOrEmpty(data.file)) package.SetStorageItems(new IStorageItem[] { await StorageFile.GetFileFromPathAsync(data.file) });
        else {
            Uri link;
            if (Uri.TryCreate(data.text, UriKind.Absolute, out link) && (link.Scheme == "https" || link.Scheme == "http")) package.SetWebLink(link);
            else package.SetText(data.text);
        }
        return package;
    }
}
