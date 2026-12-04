// SPDX-License-Identifier: MIT
// Generic CoreWindow and XAML composition contracts; no game, package or account needed.
#define COBJMACROS
#include <windows.h>
#include <d3d11.h>
#include <dxgi1_2.h>
#include <stdio.h>
#ifdef COMPOSITION
#include <roapi.h>
#include <winstring.h>
#define PROBE_PREFIX "COMPOSITION"
struct panel_native;
struct panel_native_vtable {
    HRESULT (WINAPI *query)(struct panel_native *, REFIID, void **);
    ULONG (WINAPI *addref)(struct panel_native *);
    ULONG (WINAPI *release)(struct panel_native *);
    HRESULT (WINAPI *set_swapchain)(struct panel_native *, IUnknown *);
};
struct panel_native { const struct panel_native_vtable *vtable; };
static const GUID panel_native_iid = {0xf92f19d2,0x3ade,0x45a6,{0xa2,0x0c,0xf6,0xf1,0xea,0x90,0x55,0x4b}};
#else
#define PROBE_PREFIX "COREWINDOW"
#endif
static const GUID core_window_interop = {0x45d64a29,0xa63e,0x4cb6,{0xb4,0x98,0x57,0x81,0xd2,0x98,0xcb,0x4f}};
struct window;
struct window_vtable {
    HRESULT (WINAPI *query)(struct window *, REFIID, void **);
    ULONG (WINAPI *addref)(struct window *);
    ULONG (WINAPI *release)(struct window *);
    HRESULT (WINAPI *handle)(struct window *, HWND *);
    HRESULT (WINAPI *handled)(struct window *, BYTE);
};
struct window { const struct window_vtable *vtable; LONG references; HWND hwnd; };
static ULONG WINAPI addref(struct window *window) { return InterlockedIncrement(&window->references); }
static ULONG WINAPI release(struct window *window) { return InterlockedDecrement(&window->references); }
static HRESULT WINAPI query(struct window *window, REFIID iid, void **result) {
    *result=NULL;
    if (!IsEqualGUID(iid,&IID_IUnknown) && !IsEqualGUID(iid,&core_window_interop)) return E_NOINTERFACE;
    *result=window;addref(window);return S_OK;
}
static HRESULT WINAPI handle(struct window *window, HWND *hwnd) { *hwnd=window->hwnd;return S_OK; }
static HRESULT WINAPI handled(struct window *window, BYTE value) { (void)window;(void)value;return S_OK; }
static const struct window_vtable vtable={query,addref,release,handle,handled};
int main(void) {
    ID3D11Device *device=NULL;
    ID3D11DeviceContext *context=NULL;
    IDXGIDevice *dxgi_device=NULL;
    IDXGIAdapter *adapter=NULL;
    IDXGIFactory2 *factory=NULL;
    IDXGISwapChain1 *swapchain=NULL;
    IUnknown *returned=NULL;
    ID3D11Texture2D *backbuffer=NULL, *staging=NULL;
    ID3D11RenderTargetView *view=NULL;
    D3D11_TEXTURE2D_DESC texture_desc;
    D3D11_MAPPED_SUBRESOURCE mapped;
    const float red[4]={1.0f,0.0f,0.0f,1.0f};
    struct window window={&vtable,1,NULL};
    DXGI_SWAP_CHAIN_DESC1 desc={0};
    HRESULT hr;
    int code=1;
#ifdef COMPOSITION
    HSTRING class_name=NULL;
    IInspectable *panel=NULL;
    struct panel_native *native=NULL;
    HWND composition_window=NULL, public_window=(HWND)1;
    HRESULT (WINAPI *get_window)(IUnknown *, HWND *);
    BOOL apartment=SUCCEEDED(RoInitialize(RO_INIT_MULTITHREADED));
#endif
    window.hwnd=CreateWindowExA(0,"STATIC","Generic UWP CoreWindow probe",WS_OVERLAPPEDWINDOW,0,0,128,128,NULL,NULL,GetModuleHandleW(NULL),NULL);
    if(!window.hwnd)goto done;
    hr=D3D11CreateDevice(NULL,D3D_DRIVER_TYPE_HARDWARE,NULL,0,NULL,0,D3D11_SDK_VERSION,&device,NULL,&context);
    if(FAILED(hr)) {printf("DEVICE %08lx\n",(unsigned long)hr);goto done;}
    if(FAILED(ID3D11Device_QueryInterface(device,&IID_IDXGIDevice,(void **)&dxgi_device)))goto done;
    if(FAILED(IDXGIDevice_GetAdapter(dxgi_device,&adapter)))goto done;
    if(FAILED(IDXGIAdapter_GetParent(adapter,&IID_IDXGIFactory2,(void **)&factory)))goto done;
    desc.Width=128;desc.Height=128;desc.Format=DXGI_FORMAT_R8G8B8A8_UNORM;desc.SampleDesc.Count=1;
    desc.BufferUsage=DXGI_USAGE_RENDER_TARGET_OUTPUT;desc.BufferCount=2;desc.SwapEffect=DXGI_SWAP_EFFECT_FLIP_SEQUENTIAL;
#ifdef COMPOSITION
    desc.AlphaMode=DXGI_ALPHA_MODE_PREMULTIPLIED;
    hr=IDXGIFactory2_CreateSwapChainForComposition(factory,(IUnknown *)device,&desc,NULL,&swapchain);
#else
    hr=IDXGIFactory2_CreateSwapChainForCoreWindow(factory,(IUnknown *)device,(IUnknown *)&window,&desc,NULL,&swapchain);
#endif
    printf(PROBE_PREFIX "_CREATE %08lx\n",(unsigned long)hr);
    if(FAILED(hr)||!swapchain)goto done;
#ifdef COMPOSITION
    // Exercise the same existing XAML native attachment interface as consumers.
    get_window=(void *)GetProcAddress(GetModuleHandleW(L"dxgi.dll"),"__wine_dxgi_composition_window");
    hr=get_window?get_window((IUnknown *)swapchain,&composition_window):E_NOTIMPL;
    printf("COMPOSITION_WINDOW %08lx valid=%d\n",(unsigned long)hr,IsWindow(composition_window));
    if(FAILED(hr)||!IsWindow(composition_window))goto done;
    if(SUCCEEDED(IDXGISwapChain1_GetHwnd(swapchain,&public_window))||public_window)goto done;
    if(SUCCEEDED(IDXGISwapChain1_GetCoreWindow(swapchain,&IID_IUnknown,(void **)&returned))||returned)goto done;
    if(SUCCEEDED(IDXGISwapChain1_SetFullscreenState(swapchain,FALSE,NULL)))goto done;
    const WCHAR class_text[]=L"Windows.UI.Xaml.Controls.SwapChainPanel";
    if(!apartment||FAILED(WindowsCreateString(class_text,ARRAYSIZE(class_text)-1,&class_name)))goto done;
    hr=RoActivateInstance(class_name,&panel);printf("COMPOSITION_ACTIVATE %08lx\n",(unsigned long)hr);if(FAILED(hr))goto done;
    hr=IInspectable_QueryInterface(panel,&panel_native_iid,(void **)&native);printf("COMPOSITION_NATIVE %08lx\n",(unsigned long)hr);if(FAILED(hr))goto done;
    hr=native->vtable->set_swapchain(native,(IUnknown *)swapchain);
    printf(PROBE_PREFIX "_ATTACH %08lx\n",(unsigned long)hr);
    if(FAILED(hr))goto done;
#else
    hr=IDXGISwapChain1_GetCoreWindow(swapchain,&IID_IUnknown,(void **)&returned);
    if(FAILED(hr)||returned!=(IUnknown *)&window)goto done;
#endif
    hr=IDXGISwapChain1_GetBuffer(swapchain,0,&IID_ID3D11Texture2D,(void **)&backbuffer);
    if(FAILED(hr))goto done;
    hr=ID3D11Device_CreateRenderTargetView(device,(ID3D11Resource *)backbuffer,NULL,&view);
    if(FAILED(hr))goto done;
    ID3D11DeviceContext_ClearRenderTargetView(context,view,red);
    ID3D11Texture2D_GetDesc(backbuffer,&texture_desc);
    texture_desc.Usage=D3D11_USAGE_STAGING;texture_desc.BindFlags=0;
    texture_desc.CPUAccessFlags=D3D11_CPU_ACCESS_READ;texture_desc.MiscFlags=0;
    hr=ID3D11Device_CreateTexture2D(device,&texture_desc,NULL,&staging);
    if(FAILED(hr))goto done;
    ID3D11DeviceContext_CopyResource(context,(ID3D11Resource *)staging,(ID3D11Resource *)backbuffer);
    hr=ID3D11DeviceContext_Map(context,(ID3D11Resource *)staging,0,D3D11_MAP_READ,0,&mapped);
    if(FAILED(hr))goto done;
    DWORD pixel=*(const DWORD *)mapped.pData;
    ID3D11DeviceContext_Unmap(context,(ID3D11Resource *)staging,0);
    printf(PROBE_PREFIX "_PIXEL %08lx\n",(unsigned long)pixel);
    if(pixel!=0xff0000ff)goto done;
    hr=IDXGISwapChain1_Present(swapchain,0,0);
    printf(PROBE_PREFIX "_PRESENT %08lx\n",(unsigned long)hr);
    if(FAILED(hr))goto done;
    code=0;
done:
#ifdef COMPOSITION
    if(native) { native->vtable->set_swapchain(native,NULL);native->vtable->release(native); }
    if(panel)IInspectable_Release(panel);
    if(class_name)WindowsDeleteString(class_name);
#endif
    if(view)ID3D11RenderTargetView_Release(view);
    if(staging)ID3D11Texture2D_Release(staging);
    if(backbuffer)ID3D11Texture2D_Release(backbuffer);
    if(returned)IUnknown_Release(returned);
    if(swapchain)IDXGISwapChain1_Release(swapchain);
    if(factory)IDXGIFactory2_Release(factory);
    if(adapter)IDXGIAdapter_Release(adapter);
    if(dxgi_device)IDXGIDevice_Release(dxgi_device);
    if(context)ID3D11DeviceContext_Release(context);
    if(device)ID3D11Device_Release(device);
    if(window.hwnd)DestroyWindow(window.hwnd);
#ifdef COMPOSITION
    if(apartment)RoUninitialize();
#endif
    printf(PROBE_PREFIX "_RESULT %s\n",code?"FAIL":"PASS");
    return code;
}
